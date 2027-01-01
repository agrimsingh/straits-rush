import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { Shared } from '../kit/material';
import type * as Realism from '../kit/realism';
import { Frame } from '../walk';
import { CabinReflections, CarEnv } from './cabin';

vi.mock('../kit/realism', async (orig) => ({ ...(await orig<typeof Realism>()), lookTier: () => 2 }));

it('keeps the cabin floor target off every train while drawing into it', () => {
  const cars = [new CarEnv(), new CarEnv()], f = new Frame(0, 0, 0, 0), scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.6, 0);
  let target: THREE.WebGLRenderTarget | null = null, passes = 0;
  const r = {
    shadowMap: { autoUpdate: true }, autoClear: true,
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {},
    render: () => {
      passes++;
      for (const c of cars) { expect(c.refl.value).not.toBe(target!.texture); expect(c.mirror.y).toBe(0); }
    },
  } as unknown as THREE.WebGLRenderer;
  const cabin = new CabinReflections({} as Shared);
  Object.assign(cabin, { capture: () => {}, rt: { texture: new THREE.Texture(), dispose: () => {} } });

  for (const c of [cars[0], cars[1], cars[0]]) {
    for (let i = 0; i < 3; i++) cabin.update(r, scene, cam, c, f, 0, 0, 0.016);
    expect(c.mirror.y).toBe(1);
  }
  cabin.update(r, scene, cam, null, null, 0, 0, 0.016);
  cabin.update(r, scene, cam, cars[1], f, 0, 0, 0.016);
  expect(passes).toBe(10);
  cabin.dispose();
});

it('gives each stock its own floor gloss and mirrors the C751A ceiling', () => {
  const L = { lx: 0.9, ly: 2.22, lw: 0.1, pitch: 1.8, duty: 0.8, phase: 0, top: 2.29, level: 1.8 };
  const car = (stock: string) => { const c = new CarEnv(); c.setup(L, 100, stock); return c; };
  const gloss = (s: string) => car(s).probeTurn.w;
  expect(gloss('c830')).toBeGreaterThan(gloss('c751a'));
  expect(gloss('c830')).toBe(1);
  expect(gloss('c151b')).toBeLessThan(0.2);

  const shiny = car('c751a'), matte = car('c151b'), f = new Frame(0, 0, 0, 0), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.6, 0);
  let target: THREE.WebGLRenderTarget | null = null, passes = 0;
  const r = {
    shadowMap: { autoUpdate: true }, autoClear: true,
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {},
    render: (_: unknown, c: THREE.Camera) => { passes++; expect(shiny.refl.value).not.toBe(target!.texture); expect(c.position.y).toBeGreaterThan(L.top); },
  } as unknown as THREE.WebGLRenderer;
  const cabin = new CabinReflections({} as Shared);
  Object.assign(cabin, { capture: () => {}, rt: { texture: new THREE.Texture(), dispose: () => {} } });
  for (let i = 0; i < 2; i++) cabin.update(r, scene, cam, shiny, f, 0, 0, 0.016);
  expect(shiny.mirror.y).toBe(1); expect(shiny.mirror.w).toBe(2);
  cabin.update(r, scene, cam, matte, f, 0, 0, 0.016);
  expect(shiny.mirror.y).toBe(0); expect(matte.mirror.y).toBe(0); expect(passes).toBe(2);
  cabin.dispose();
});
