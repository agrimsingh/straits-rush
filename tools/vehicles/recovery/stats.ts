// npm run headless -- tools/vehicles/recovery/stats.ts
import * as THREE from 'three';
import { visibleBounds } from '../../../src/vehicles/core/stage';
import { SkipModel } from '../../../src/vehicles/recovery';

const t0 = performance.now();
const m = new SkipModel();
const ms = performance.now() - t0;
const b = visibleBounds(m.object), f = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(2));
console.log(JSON.stringify({ ...m.stats(), buildMs: Math.round(ms), size: f(b.getSize(new THREE.Vector3())), centre: f(b.getCenter(new THREE.Vector3())) }));
