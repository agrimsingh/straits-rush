import { describe, expect, it, vi } from 'vitest';
import { setFeelPreference, useFeelStore } from '../../../core/feel';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { SimEventMap } from '../../../sim/events';
import { tuning } from '../../../sim/kart/tuning';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { ScriptedDriver, makeEvent } from '../../../vehicles/preview/scenarios';
import { FxHost } from '../core/host';
import { releaseFx, useFx } from '../lib';
import plugin from './feel.fx';
import { FeelFx } from './feelFx';
import { screenActive } from './screen';
import { Envelopes, blurFor, comfortOf, feelEnabled, syncedBlur, type CamFeel } from './state';

async function setup(ui: Record<string, unknown> = {}, cameraFx?: unknown) {
  const quality = QUALITY_PRESETS.medium, env = createEnv();
  const v = await createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: 0 });
  const camera = new THREE.PerspectiveCamera(55, 16 / 9);
  const post: { overlay?: unknown } = {};
  const svc: Record<string, unknown> = { render: { pipeline: { post } }, uiSettings: ui, cameraFx };
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 1, vehicles: [v], focus: 0, race: null, items: new BasicItemFeed(1), groundAt: () => 0, services: { get: (k: string) => svc[k] } as never }, ['none']);
  const feel = new FeelFx(host.world);
  const driver = new ScriptedDriver(v, 'drive', (t, p, now) => host.emit(makeEvent(t, p, now)));
  let t = 0;
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      t += 1 / 60;
      driver.step(1 / 60, t, 0);
      camera.position.set(0, 2, 6).applyQuaternion(v.root.quaternion).add(v.root.position); camera.lookAt(v.root.position);
      feel.update(1 / 60); host.update(1 / 60, t); feel.lateUpdate(); host.lateUpdate(1 / 60, t);
    }
  };
  const kit = useFx(host.world);
  const emit = <T extends keyof SimEventMap>(type: T, p: SimEventMap[T]) => host.emit(makeEvent(type, p, t));
  return { host, feel, post, run, kit, emit, done: () => { feel.dispose(); releaseFx(kit); host.dispose(); } };
}

describe('feel fx', () => {
  it('follows a changed preference when the next race builds its effects', async () => {
    const t = await setup();
    useFeelStore(null); vi.stubGlobal('location', { search: '' });
    try {
      const world = { ...t.host.world, race: {} as never };
      expect(plugin.create(t.host.world)).not.toBeInstanceOf(FeelFx);
      const first = plugin.create(world);
      expect(first).toBeInstanceOf(FeelFx);
      first.dispose();
      setFeelPreference(true, 'fx');
      const next = plugin.create(world);
      expect(next).toBeInstanceOf(FeelFx);
      next.dispose();
      setFeelPreference(false, 'fx');
      expect(plugin.create(world)).not.toBeInstanceOf(FeelFx);
    } finally { vi.unstubAllGlobals(); useFeelStore(null); t.done(); }
  });

  it('is enabled only by the shared switch', () => {
    expect(feelEnabled('')).toBe(true);
    expect(feelEnabled('?feel=0')).toBe(false);
    expect(feelEnabled('?feel=cam,hud')).toBe(false);
    expect(feelEnabled('?feel=1')).toBe(true);
    expect(feelEnabled('?a=1&feel=cam,fx')).toBe(true);
  });

  it('grows blur with speed and boost and honours comfort', () => {
    const c = tuning.camera;
    expect(blurFor(0, 0, 1)).toBe(0);
    expect(blurFor(c.speedFxCruise, 0, 1)).toBeGreaterThan(0);
    expect(blurFor(1, 0, 1)).toBeGreaterThan(blurFor(c.speedFxCruise, 0, 1));
    expect(blurFor(0.5, 0, 0.5)).toBeCloseTo(blurFor(1, 0, 1) / 2);
    expect(comfortOf({ blur: 1, reducedMotion: true }, undefined).motion).toBe(0);
    expect(comfortOf(undefined, { motionBlur: false }).motion).toBe(0);
    expect(comfortOf(undefined, { reducedMotion: true }).pulse).toBeLessThan(1);
  });

  it('limits repeated impact pulses', () => {
    const e = new Envelopes();
    expect(e.impact(0.1)).toBe(false);
    expect(e.impact(0.8)).toBe(true);
    e.step(0.1);
    expect(e.impact(0.8)).toBe(false);
    e.step(2);
    expect(e.pulse()).toBe(0);
  });

  it('answers boosts and impacts, then clears', async () => {
    const s = await setup();
    s.run(1.5);
    expect(s.post.overlay).toBe(s.feel.screen);
    s.emit('boost', { kart: 0, source: 'item', duration: 1.5, power: 1.2 });
    s.run(0.05);
    expect(s.kit.stats().glow).toBeGreaterThan(10);
    expect(s.feel.env.surge).toBeGreaterThan(0.3);
    s.run(2);
    s.emit('wallHit', { kart: 0, impact: 16, normal: { x: 1, y: 0, z: 0 } });
    s.run(0.05);
    expect(s.kit.stats().lit).toBeGreaterThan(2);
    expect(s.feel.screen.s.desat).toBeGreaterThan(0.1);
    s.run(3);
    expect(s.kit.stats().lit).toBe(0);
    s.done();
    expect(s.post.overlay).toBeNull();
  });

  it('drops screen motion under reduced motion', async () => {
    const s = await setup({ reducedMotion: true });
    s.run(1.5);
    s.emit('boost', { kart: 0, source: 'item', duration: 1.5, power: 1.2 });
    s.run(0.1);
    expect(screenActive(s.feel.screen.s)).toBe(false);
    s.emit('hit', { kart: 0, kind: 'tumble', source: 'item' });
    s.run(0.05);
    expect(s.feel.screen.s.desat).toBeGreaterThan(0); expect(s.feel.screen.s.desat).toBeLessThan(tuning.feelFx.pulseDesat * 0.5);
    expect(s.feel.screen.s.blur).toBe(0);
    s.done();
  });

  it('follows the camera layer when present', async () => {
    const feel: CamFeel = { speed: 0.7, vibration: 0.5, surge: 0, drift: 0, impact: 0, impactX: 0, impactY: 0, impactKind: 'none', impactCount: 0, crash: 0 };
    const s = await setup({}, { speedFx: 0.8, comfort: () => ({ blur: 1, shake: 1, fovKick: 1, reducedMotion: false }), feel });
    s.run(1);
    const steady = s.feel.screen.s.blur;
    feel.surge = 1; s.run(0.05);
    expect(s.feel.screen.s.blur).toBeGreaterThan(steady);
    expect(syncedBlur(1, feel, comfortOf(undefined, undefined))).toBeLessThanOrEqual(tuning.feelFx.camBlurMax);
    feel.surge = 0;
    s.emit('wallHit', { kart: 0, impact: 16, normal: { x: 1, y: 0, z: 0 } });
    s.run(0.05);
    expect(s.feel.screen.s.desat).toBe(0);
    Object.assign(feel, { impact: 0.9, impactX: 1, impactY: 0.2, impactKind: 'wall', impactCount: 1, crash: 1 });
    s.run(0.05);
    const S = s.feel.screen.s;
    expect(S.desat).toBeGreaterThan(0.1); expect(S.dirX).toBe(1); expect(S.smear).toBeGreaterThan(0);
    s.run(0.6);
    expect(S.desat).toBe(0);
    s.done();
  });

  it('treats a scripted launch as a boost', async () => {
    const s = await setup({}, { speedFx: tuning.camera.speedFxCruise });
    s.run(1);
    const cruise = s.feel.screen.s.blur;
    s.emit('track:transferStart' as never, { kart: 0, transfer: 'x' } as never);
    s.run(1);
    expect(s.feel.screen.s.blur).toBeGreaterThan(cruise * 1.5);
    s.emit('track:transferEnd' as never, { kart: 0, transfer: 'x' } as never);
    s.run(2);
    expect(s.feel.screen.s.blur).toBeCloseTo(cruise, 2);
    s.done();
  });
});
