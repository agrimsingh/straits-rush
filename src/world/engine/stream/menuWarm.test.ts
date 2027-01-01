import * as THREE from 'three';
import { expect, it } from 'vitest';
import { parseParams } from '../../../core/params';
import type { GameOptions } from '../../../core/world-types';
import type { GlBackend } from '../../../perf/precompile/glBackend';
import type { Variant } from '../../../perf/precompile/variants';
import { evaluateSky } from '../../../render/sky/model';
import { tracks } from '../../../sim/registry';
import { holdMenuAssets, menuHold } from './menuSamples';
import { cpuProbe, MENU_WARM, MenuQueue, nightAt, Pacer, planFor, wantsMenuWarm, weakDevice } from './menuWarm';

it('stays off in capture mode and with its flag', () => {
  expect(wantsMenuWarm(parseParams(''))).toBe(false);
  expect(wantsMenuWarm(parseParams('?menu=1&quality=high&menuWarm=1'))).toBe(true);
  for (const q of ['menuWarm=0', 'prewarm=0', 'manual=1&menu=1', 'capture=1&menu=1', 'perf=bench', 'demo=1', 'sandbox=x']) expect(wantsMenuWarm(parseParams(q.startsWith('menuWarm') ? '?' + q : '?menuWarm=1&' + q))).toBe(false);
});

it('plans the selected race with its time of day', () => {
  const def = [...tracks.values()].find((t) => t.env?.timeOfDay !== undefined)!;
  const ctx = (q = '') => ({ params: parseParams(q), env: { timeOfDay: 16.5 }, game: { tracks: [...tracks.values()] }, quality: { tier: 'high' } }) as any;
  const ui = (o: GameOptions) => ({ top: 'home', flow: { sel: { mode: 'race', trackId: def.id, cupId: 'c', racerId: 'a', kartId: 'b' }, options: () => ({ ...o }) }, catalog: { cup: () => ({ trackIds: [def.id] }) } });
  expect(planFor(ui({ mode: 'race', track: def.id }), ctx())).toMatchObject({ def, hours: def.env!.timeOfDay });
  expect(planFor(ui({ mode: 'race', track: def.id, timeOfDay: 9 }), ctx())!.hours).toBe(9);
  expect(planFor(ui({ mode: 'race', track: def.id }), ctx('?time=11'))!.hours).toBe(11);
  expect(planFor(ui({ mode: 'gp', track: 'greybox' }), ctx())!.def).toBe(def);
});

it('matches the sky model without touching the scene', () => {
  const scene = new THREE.Scene(), dome = new THREE.Object3D();
  dome.name = 'sr-sky-dome'; scene.add(dome);
  const ctx = { scene, services: { get: () => ({ env: { dayOfYear: 363 } }) } } as any;
  for (const hours of [12, 18.5, 18.9, 19.3, 22]) expect(nightAt(ctx, hours)).toBeCloseTo(evaluateSky({ hours, dayOfYear: 363, cloudCover: 0.1, overcast: 0, rain: 0, haze: 0.6 }).night, 5);
});

it('compiles shared content before landmarks and shadows', async () => {
  const order: string[] = [];
  const gl = { lights: [], scanLights: () => 'x', isReady: () => false, issue: async ([v]: Variant[]) => { order.push(v.object.name); } } as unknown as GlBackend;
  const q = new MenuQueue({ shadowMap: { enabled: false } } as unknown as THREE.WebGLRenderer, gl);
  const mesh = (n: string) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()); m.name = n; return m; };
  q.refresh();
  const a = mesh('shared');
  await Promise.all([q.add(mesh('landmark'), 1), q.add(a, 0), q.add(a, 0)]);
  expect(order).toEqual(['shared', 'landmark']);
  const dropped = q.add(mesh('late'));
  q.clear();
  await dropped;
  expect(order).toHaveLength(2);
});

it('skips weak devices', () => {
  expect(weakDevice(2, { hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
  expect(weakDevice(1, {})).toBe(false);
  expect(weakDevice(0, { hardwareConcurrency: 8 })).toBe(true);
  expect(weakDevice(2, { hardwareConcurrency: 2 })).toBe(true);
  expect(weakDevice(2, { hardwareConcurrency: 8, deviceMemory: 2 })).toBe(true);
});

it('backs off after input and slow frames and stops after repeated hitches', () => {
  let t = 1000;
  const p = new Pacer(() => t), frame = (ms: number) => { t += ms; p.frame(); };
  frame(0); frame(16);
  expect(p.calm).toBe(true);
  p.input(); frame(16);
  expect(p.calm).toBe(false);
  t += MENU_WARM.quietMs; p.reset(); frame(0);
  frame(300);
  expect(p.calm).toBe(false);
  expect(p.hitches).toBe(0);
  p.counting = true;
  for (let i = 0; i < MENU_WARM.hitches; i++) { expect(p.spent).toBe(false); frame(150); }
  expect(p.spent).toBe(true);
  p.reset();
  expect(p.spent).toBe(false);
});

it('stops sooner after long stalls and probes the CPU', () => {
  let t = 1000;
  const p = new Pacer(() => t);
  p.counting = true; p.frame();
  for (let i = 0; i < MENU_WARM.hitches / 2; i++) { t += 300; p.frame(); }
  expect(p.spent).toBe(true);
  let c = 0;
  expect(cpuProbe(() => (c += 4))).toBe(4);
});

it('holds asset work until released', async () => {
  const release = holdMenuAssets();
  let done = false;
  void menuHold.wait!.then(() => { done = true; });
  await Promise.resolve();
  expect(done).toBe(false);
  release();
  await Promise.resolve();
  expect(done).toBe(true);
  expect(menuHold.wait).toBeNull();
});
