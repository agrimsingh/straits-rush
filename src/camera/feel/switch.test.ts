import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { Session } from '../../app/session';
import { setFeelPreference, useFeelStore } from '../../core/feel';
import type { WorldContext } from '../../core/world-types';
import { createArena } from '../../sim/registry';
import chaseCameraSystem from '../chase.system';

afterEach(() => useFeelStore(null));

it('follows changed cam and shots preferences at each race start', () => {
  useFeelStore(null);
  const services = new Map<string, any>();
  const ctx = { params: { raw: new URLSearchParams('') }, race: null, camera: new THREE.PerspectiveCamera(60, 16 / 9, 16 / 9, 8000), services: { provide: (n: string, s: unknown) => services.set(n, s), get: (n: string) => services.get(n) } } as unknown as WorldContext;
  const sys = chaseCameraSystem();
  sys.init!(ctx);
  const fx = services.get('cameraFx');
  const start = () => {
    const race = new Session(createArena());
    sys.onRaceStart!(race, ctx);
    const seen = ['feel' in fx, 'shot' in fx];
    sys.onRaceEnd!(race, ctx);
    return seen;
  };
  expect(start()).toEqual([true, true]);
  setFeelPreference(true);
  expect(start()).toEqual([true, true]);
  setFeelPreference(false, 'shots');
  expect(start()).toEqual([true, false]);
  setFeelPreference(false);
  expect(start()).toEqual([false, false]);
});
