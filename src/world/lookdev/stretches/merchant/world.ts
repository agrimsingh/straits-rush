import * as THREE from 'three';
import { after, before, type Patches } from './patch';

const COMMON = '#include <common>';
const PHYS = '#include <lights_physical_fragment>';
const WORLD = 'transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz)';

const COVER = /* glsl */ `
uniform sampler2D mcCover; uniform vec4 mcCoverBox;
bool mcCovered(vec3 w, float above) {
  vec2 c = (w.xz - mcCoverBox.xy) * mcCoverBox.zw;
  if (c.x <= 0.0 || c.y <= 0.0 || c.x >= 1.0 || c.y >= 1.0) return false;
  vec2 k = textureLod(mcCover, c, 0.0).rg;
  float dy = w.y - k.y;
  return k.x > 0.5 && dy > -2.5 && dy < above;
}
`;

const HIDE = new Set(['road-markings', 'road-wear', 'trackside-overlay', 'trackside-road', 'trackside-scan-road', 'trackside-decal']);
const GROUND = new Set(['roads-uber', 'roads-ground', 'roads-ground-hero']);

/** Hides the road under this stretch's surface. */
export function worldVisitor(p: Patches, cover: { tex: THREE.Texture; box: THREE.Vector4 }) {
  const uniforms = { mcCover: { value: cover.tex }, mcCoverBox: { value: cover.box } };
  return (root: THREE.Object3D) => root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m) || !m.isMeshStandardMaterial) return;
    if (GROUND.has(m.name) || HIDE.has(m.name)) {
      const above = GROUND.has(m.name) ? '0.6' : '0.8';
      p.add(m, 'hide' + above, uniforms, (s) => {
        if (s.fragmentShader.includes(PHYS)) s.fragmentShader = before(after(s.fragmentShader, COMMON, COVER), PHYS, `if (mcCovered(${WORLD}, ${above})) discard;`);
      });
    }
  });
}
