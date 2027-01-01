import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createEnv } from '../../core/env';
import { QUALITY_PRESETS } from '../../core/quality';
import { tuning } from '../../sim/kart/tuning';
import { Assets } from '../../world/engine/assets';
import { visibleBounds } from '../core/stage';
import { createVehicle, type Vehicle } from '../core/vehicle';
import { RescueDirector, type Carry } from './director';
import { SkipModel, createRecoveryModel } from './index';
import { scriptCarry } from './script';

const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true };
const make = async (n: number) => Promise.all(Array.from({ length: n }, (_, i) => createVehicle(env, { racerId: null, kartId: 'proxy', seed: i })));
const cam = new THREE.Vector3(0, 2, 5);

function run(d: RescueDirector, vs: Vehicle[], secs: number, on: (i: number) => boolean, each?: (t: number) => void) {
  for (let k = 0; k < secs * 60; k++) {
    const t = k / 60, live = t < tuning.recovery.duration;
    vs.forEach((v, i) => { v.basePos.y = live && on(i) ? scriptCarry(t, {} as Carry) : 0; v.step(1 / 60, false); });
    d.update(1 / 60, cam, vs, 0, (i, o) => { if (!live || !on(i)) return null; scriptCarry(t, o); return o; });
    each?.(t);
  }
}

describe('Skip', () => {
  it('fits its budget and is centred', () => {
    const m = new SkipModel(env), s = m.stats();
    expect(s.triangles).toBeGreaterThan(7000);
    expect(s.triangles).toBeLessThan(11000);
    expect(s.draws).toBeLessThanOrEqual(3);
    const icon = createRecoveryModel(env), b = visibleBounds(icon.object);
    expect(b.getCenter(new THREE.Vector3()).length()).toBeLessThan(0.25);
    expect(b.min.y).toBeGreaterThan(-0.6);
  });

  it('carries, releases and leaves', async () => {
    const [v] = await make(1);
    let wash = 0;
    const d = new RescueDirector({ env, max: 2, range: 50, ground: () => 0, burst: (p) => { wash++; expect(p.y).toBe(0); } });
    for (let n = 1; n <= 2; n++) {
      let sent = false;
      run(d, [v], 4.5, () => true, (t) => {
        if (t > 1 && t < 1.5) {
          expect(v.carry.active).toBe(true);
          expect(v.pivot.position.y).toBeCloseTo(0.5 + v.carry.lift, 5);
          const y = v.toWorld([0, 0, 0], new THREE.Vector3()).y;
          expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(1.2);
        }
        if (!sent && t > tuning.recovery.duration) { sent = true; d.respawned(v, 0, true, cam, v.basePos); expect(v.carry).toEqual({ active: false, lift: 0, sway: 0 }); }
      });
      expect(d.rescued(0)).toBe(n);
      expect(d.live).toBe(0);
    }
    expect(wash).toBeGreaterThan(4);
    expect(d.root.children.length).toBe(1);
  });

  it('handles instant respawns and limits the crowd', async () => {
    const vs = await make(5);
    vs[4].basePos.x = 500; vs[4].step(0);
    const d = new RescueDirector({ env, max: 2, range: 50, ground: () => null, burst: () => {} });
    d.respawned(vs[0], 0, true, cam, vs[0].basePos);
    d.respawned(vs[4], 4, false, cam, vs[4].basePos);
    expect(d.live).toBe(1);
    run(d, vs, 0.2, () => false);
    expect(vs[0].carry.active).toBe(true);
    run(d, vs, 3, () => false);
    expect(d.live).toBe(0); expect(vs[0].carry.active).toBe(false);
    run(d, vs, 0.5, (i) => i > 0);
    expect(d.live).toBe(2);
    d.dispose();
    for (const v of vs) expect(v.carry.active).toBe(false);
  });
});
