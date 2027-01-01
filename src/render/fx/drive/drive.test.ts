import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { SimEventMap } from '../../../sim/events';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { ScriptedDriver, makeEvent } from '../../../vehicles/preview/scenarios';
import { FxHost } from '../core/host';
import { RibbonStyle, releaseFx, useFx } from '../lib';

async function setup(n = 1) {
  const quality = QUALITY_PRESETS.medium, env = createEnv();
  const vehicles = await Promise.all(Array.from({ length: n }, (_, i) => createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: i })));
  const camera = new THREE.PerspectiveCamera();
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 0.7, vehicles, focus: 0, race: null, items: new BasicItemFeed(n), groundAt: () => 0 }, ['drive']);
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
  return { host, drivers, run, kit, emit, done: () => { releaseFx(kit); host.dispose(); } };
}

describe('drive fx', () => {
  it('runs a full grid of surging karts within budget', async () => {
    const s = await setup(12);
    for (const d of s.drivers) d.name = 'drift3';
    s.run(1);
    const st = s.kit.stats();
    expect(st.draws).toBeLessThanOrEqual(4); expect(st.glow).toBeGreaterThan(20); expect(st.ribbonSegments).toBeGreaterThan(20);
    s.host.update(0, 1); s.host.lateUpdate(0, 1);
    expect(s.kit.stats().ribbonSegments).toBe(st.ribbonSegments);
    s.done();
  });
  it('joins the rear wheels with an arc on every frame of a surge', async () => {
    const s = await setup();
    s.drivers[0].name = 'drift3';
    s.run(1.5);
    const stroke = vi.spyOn(s.kit, 'stroke');
    for (let i = 0; i < 20; i++) {
      stroke.mockClear(); s.run(1 / 60);
      expect(stroke.mock.calls.filter((c) => c[2].style === RibbonStyle.Bridge).length).toBe(1);
      expect(stroke.mock.calls.filter((c) => c[2].style === RibbonStyle.Charge).length).toBe(2);
    }
    s.done();
  });
  it('draws the charge in before firing a drift boost', async () => {
    const s = await setup();
    s.drivers[0].name = 'drift3';
    s.run(1.5);
    s.drivers[0].name = 'drive';
    const spawned = vi.spyOn(s.kit, 'spawn');
    s.emit('driftEnd', { kart: 0, level: 3 });
    s.emit('boost', { kart: 0, source: 'drift', duration: 1.4, power: 1.15, level: 3 });
    s.run(0.05);
    expect(s.kit.stats().ribbonSegments).toBeGreaterThan(20);
    expect(spawned).not.toHaveBeenCalled();
    s.run(0.1);
    expect(spawned.mock.calls.length).toBeGreaterThan(40);
    s.done();
  });
  it('answers each one-shot and stays quiet otherwise', async () => {
    const s = await setup();
    s.run(0.2);
    expect(s.kit.stats().draws).toBe(0);
    const fire = (f: () => void) => { f(); s.run(0.05); const st = s.kit.stats(); s.run(3); expect(s.kit.stats().draws).toBe(0); return st.glow + st.lit + st.ribbonSegments; };
    expect(fire(() => s.emit('driftLevel', { kart: 0, level: 2 }))).toBeGreaterThan(10);
    expect(fire(() => s.emit('rocketStart', { kart: 0, quality: 'perfect' }))).toBeGreaterThan(10);
    expect(fire(() => s.emit('rocketStart', { kart: 0, quality: 'burnout' }))).toBeGreaterThan(2);
    expect(fire(() => s.emit('trick', { kart: 0 }))).toBeGreaterThan(5);
    const coin = fire(() => s.emit('boost', { kart: 0, source: 'coins', duration: 0.1, power: 1 }));
    expect(coin).toBeGreaterThan(0); expect(coin).toBeLessThan(6);
    s.done();
  });
});
