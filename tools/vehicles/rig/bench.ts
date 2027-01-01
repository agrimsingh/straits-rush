// Cost of the shared animator per racer. npm run headless -- tools/vehicles/rig/bench.ts
import * as THREE from 'three';
import { racerInfo } from '../../../src/vehicles/core/catalog';
import { Drive } from '../../../src/vehicles/core/drive';
import { FIT } from '../../../src/vehicles/core/fit';
import { chain, createRig } from '../../../src/vehicles/core/rig';
import type { Lod } from '../../../src/vehicles/core/types';
import { createAnimator, EMOTES } from '../../../src/vehicles/rig';

export default function () {
  for (const lod of [0, 1, 2] as Lod[]) {
    const rig = createRig([...chain('tail', 'hips', FIT.tailPath), ...['jaw', 'eyeL', 'eyeR', 'lidL', 'lidR', 'earL', 'earR'].map((name) => ({ name, parent: 'head', pos: [0, 1, 0.1] as const }))]);
    const object = new THREE.Group(); object.add(rig.root);
    const a = createAnimator({ object, rig, setLod() {} }, racerInfo('mika')!);
    const d = new Drive(1); d.s.lod = lod; d.s.focus = lod === 0; d.input.speed = 22;
    const run = (n: number) => { for (let i = 0; i < n; i++) { d.input.steer = Math.sin(i * 0.05); if (i % 90 === 0) d.trigger(EMOTES[(i / 90) % 5]); d.step(1 / 60); a.update(1 / 60, d.s); } };
    run(3000);
    const t = performance.now(); run(20000); const all = performance.now() - t;
    const t2 = performance.now(); for (let i = 0; i < 20000; i++) d.step(1 / 60);
    console.log(`LOD${lod}: ${(((all - (performance.now() - t2)) / 20000) * 1000).toFixed(1)} us per frame`);
  }
}
