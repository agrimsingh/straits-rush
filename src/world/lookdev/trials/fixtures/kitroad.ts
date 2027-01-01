// Fits the game's own road to the fixed exposure of a floodlit run.
import * as THREE from 'three';
import { STATIC_BASE } from '../../../../render/lighting/city/layout';
import { extendMaterial, type LocalLightDesc } from '../../../../render/lighting/shared';

const gain = { value: 1 };
const done = new WeakSet<THREE.Material>();
const ROAD = /^(trackside-(road|decal|overlay)|roads:(ground:(flat|hero)|markings|wear|surface))/;
const RANGE = 'if (q >= 1.0) continue;';
const MARKED = 'mod(A.xz * 64.0, 4.0)';
const SKIP = `${RANGE}\n      if (idf >= ${STATIC_BASE}.0 && all(equal(${MARKED}, vec2(1.0)))) continue;`;
const mark = (v: number) => (Math.round(v * 16) * 4 + 1) / 64;

/** Seat a light on the grid the trackside kit uses for its baked lights, so the road below skips it. */
export const offRoad = (l: LocalLightDesc): LocalLightDesc => ({ ...l, position: { x: mark(l.position.x), y: l.position.y, z: mark(l.position.z) } });

function adopt(root: THREE.Object3D | undefined) {
  root?.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !ROAD.test(m.name)) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (done.has(mat)) continue;
      done.add(mat);
      extendMaterial(mat, {
        id: 'fixtures-kit-road', order: 3000, uniforms: { fxRoad: gain },
        apply(s) {
          let f = s.fragmentShader.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin);
          if (!f.includes(MARKED) && !f.includes('uTsGrid')) f = f.replace(RANGE, SKIP);
          s.fragmentShader = 'uniform float fxRoad;\n' + f.replace('#include <opaque_fragment>', 'outgoingLight *= fxRoad;\n#include <opaque_fragment>');
        },
      });
    }
  });
}

/** Scales the road's output to `k` as the run's exposure comes in. */
export function fitKitRoad(kit: THREE.Object3D | undefined, city: THREE.Object3D, k: number) {
  adopt(kit);
  let n = 0, held = false;
  const apply = (w: number) => {
    if (w <= 0 && !held) return;
    held = w > 0;
    // City road tiles stream in.
    if (held && n++ % 20 === 0) adopt(city.getObjectByName('roads'));
    gain.value = 1 + (k - 1) * w;
  };
  return { apply, release: () => apply(0) };
}
