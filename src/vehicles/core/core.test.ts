import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { QUALITY_PRESETS } from '../../core/quality';
import { createEnv } from '../../core/env';
import { Assets } from '../../world/engine/assets';
import { KARTS, RACERS, liveryFor } from './catalog';
import { createKartState } from '../../sim/types';
import { inputFromKart } from './drive';
import { RewardPaint } from './rewards';
import { FIT } from './fit';
import { gripPoint } from './ik';
import { createRig } from './rig';
import { createVehicle, lodForDistance } from './vehicle';
import { ScriptedDriver, SCENARIOS } from '../preview/scenarios';

describe('vehicle core', () => {
  it('has a full grid', () => { expect(RACERS.length).toBe(12); expect(KARTS.length).toBe(6); expect(liveryFor('tongkang', 'mika').secondary).toBe('#0F8C8A'); });
  it('steers left', () => { expect(gripPoint(-1, 0.5, new THREE.Vector3()).y).toBeLessThan(FIT.wheelCenter[1]); });
  it('binds in kart space', () => { const r = createRig(); expect(r.bones.handL.getWorldPosition(new THREE.Vector3()).x).toBeLessThan(0); });
  it('hysteresis', () => { expect(lodForDistance(20, 0)).toBe(1); expect(lodForDistance(13.5, 1)).toBe(1); });
  it('wears reward colours', () => {
    const base = { primary: '#111111', secondary: '#222222', trim: '#333333' }, seen: string[] = [];
    let livery: { primary?: string } = {};
    const r = new RewardPaint(base, { loadout: () => ({ livery }) }, (l) => seen.push(l.primary));
    livery = { primary: '#ff0000' }; r.update(1);
    livery = {}; r.update(1);
    expect(seen).toEqual(['#ff0000', '#111111']);
  });
  it('rolls onto a ridden wall', async () => {
    const v = await createVehicle({ renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true }, { racerId: null, kartId: 'proxy' });
    const k = createKartState(0, { mode: 'wall' });
    (k.ext as any).handling = { mode: 'wall', ext: { bodyRoll: -1.1, wallSide: 1 } };
    inputFromKart(k, v.drive.input);
    v.step(1 / 60);
    expect(v.root.position.x).toBeLessThan(0);
    expect(v.toWorld([0, 1, 0], new THREE.Vector3()).x).toBeGreaterThan(v.root.position.x + 0.5);
  });
  it('runs every scenario finite', async () => {
    const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true };
    const v = await createVehicle(env, { racerId: 'proxy', kartId: 'proxy' });
    for (const s of SCENARIOS) {
      const d = new ScriptedDriver(v, s, () => {});
      for (let i = 1; i < 200; i += 3) d.step(0.05, i * 0.033, 0);
      v.root.traverse((o) => expect(Number.isFinite(o.matrixWorld.elements[13])).toBe(true));
    }
  });
});
