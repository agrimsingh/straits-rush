import type * as THREE from 'three';
import { addWaterBody, reflections } from '../../../render/lighting/shared/hooks';
import { defineBake, defineBuild, MeshBuilder, type BakeLight, type Lod } from '../_kit/kit';
import { buildBase } from './base';
import { highDetail, ultraDetail } from './detail';
import { WATER_NAME } from './ground';
import { buildShell } from './shell';
import { WATER_Y } from './site';
import { Skin } from './skin';
import { pondMirror } from './surfaces';

const lights = new Map<Lod, BakeLight[]>();
const LEVEL = 4 + WATER_Y;

export default defineBuild({
  bake: defineBake({
    lights: (lod) => lights.get(lod) ?? buildBase(new MeshBuilder(lod, 'artscience-museum')),
    size: [3072, 1024, 0], aoRadius: 3, lightGain: 1, bounce: 1.2, spill: 0, maxLight: 6,
  }),
  build(b, lod) {
    buildShell(b, new Skin(b));
    lights.set(lod, buildBase(b));
    b.detail('high', highDetail);
    b.detail('ultra', ultraDetail);
  },
  update(root) {
    if (!root.userData.pond) {
      const mesh = root.getObjectByName(WATER_NAME) as THREE.Mesh | undefined;
      root.userData.pond = mesh ?? true;
      if (mesh) mesh.userData.lmRelease = addWaterBody({ kind: 'pond', mesh, level: LEVEL });
    }
    // The renderer mirrors one water level at a time. While that is the bay, sink this surface
    // under the stand-in that reflects the bowl analytically.
    const mesh = root.userData.pond as THREE.Mesh | true;
    const on = mesh !== true && !!reflections.planar && Math.abs(reflections.planar.level - LEVEL) < 0.5;
    pondMirror.value = on ? 1 : 0;
    if (mesh !== true) mesh.position.y = on ? 0 : -0.2;
  },
});
