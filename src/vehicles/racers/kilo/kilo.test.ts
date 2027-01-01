import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { FIT } from '../../core/fit';
import type { Lod } from '../../core/types';
import { createVehicle } from '../../core/vehicle';
import { SCENARIOS, ScriptedDriver } from '../../preview/scenarios';
import { BARREL, allRams } from './layout';
import { BONES, BUDGET, buildKilo } from './model';

const inside = (x: number, y: number, z: number, e = 0.004) => y <= FIT.maxRacerY &&
  Object.values(FIT.clearance).some(({ min, max }) => x >= min[0] - e && x <= max[0] + e && y >= min[1] - e && y <= max[1] + e && z >= min[2] - e && z <= max[2] + e);

describe('kilo', () => {
  BUDGET.forEach((cap, l) => it(`LOD${l} fits the budget and the cockpit`, () => {
    const b = buildKilo(l);
    expect(b.idx.length / 3).toBeLessThanOrEqual(cap);
    const out: Record<string, string> = {};
    for (const i of new Set(b.idx)) {
      const [x, y, z] = b.pos.slice(i * 3, i * 3 + 3);
      if (!inside(x, y, z)) out[BONES[b.bone[i * 3]]] = [x, y, z].map((v) => v.toFixed(3)).join(',');
      if (!b.nrm.slice(i * 3, i * 3 + 3).every(Number.isFinite)) throw new Error('bad normal');
    }
    expect(out).toEqual({});
  }));

  it('draws once per LOD and keeps rams joined through every scenario', async () => {
    const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true };
    const v = await createVehicle(env, { racerId: 'kilo', kartId: 'proxy' });
    const r = v.racer!;
    expect(r.style?.kind).toBe('rigid');
    for (const l of [0, 1, 2] as Lod[]) {
      v.setLod(l); let n = 0;
      r.object.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) { n++; expect(o.castShadow).toBe(l < 2); } });
      expect(n).toBe(1);
    }
    v.setLod(0);
    const range: Record<string, [number, number]> = {};
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    const rams = allRams().map((m) => ({ m, a: r.rig.extra[`${m.id}_barrel`], b: r.rig.extra[`${m.id}_rod`], len: r.rig.bind[`${m.id}_barrel`].distanceTo(r.rig.bind[`${m.id}_rod`]) }));
    for (const s of [...SCENARIOS]) {
      const d = new ScriptedDriver(v, s, () => {});
      for (let i = 0; i < 120; i++) {
        d.step(1 / 30, i / 30, 0);
        for (const m of rams) {
          const k = A.setFromMatrixPosition(m.a.matrixWorld).distanceTo(B.setFromMatrixPosition(m.b.matrixWorld)) / m.len;
          const q = (range[m.m.id] ??= [9, 0]); q[0] = Math.min(q[0], k); q[1] = Math.max(q[1], k);
        }
      }
    }
    for (const e of ['throwBack', 'trick', 'lose', 'select'] as const) {
      v.drive.trigger('none'); v.drive.trigger(e, 3);
      for (let i = 0; i < 90; i++) {
        v.step(1 / 30);
        for (const m of rams) { const k = A.setFromMatrixPosition(m.a.matrixWorld).distanceTo(B.setFromMatrixPosition(m.b.matrixWorld)) / m.len, q = range[m.m.id]; q[0] = Math.min(q[0], k); q[1] = Math.max(q[1], k); }
      }
    }
    for (const [id, [lo, hi]] of Object.entries(range)) expect(lo > BARREL && hi < 1.8, `${id} stroke ${lo.toFixed(2)}..${hi.toFixed(2)}`).toBe(true);
    v.dispose();
  });
});
