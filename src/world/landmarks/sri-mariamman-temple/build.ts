import type * as THREE from 'three';
import { defineBuild, lift, ringRect, type MeshBuilder, type Vec2 } from '../_kit/kit';
import bake from './bake';
import { highDetail, ultraDetail } from './detail';
import { fixtures } from './fixtures';
import { flanks, gate } from './gate';
import { compound } from './hall';
import { GF, GH, GZ, NORTH, onNorth, wing } from './layout';
import { M } from './materials';
import { boundary } from './wall';
import { southWing } from './wing';

const GAIN = 5.0;

/** TEXCOORD_1 of the sculpture mesh: x scales the night light per figure, y blends it from warm to cool. */
function weighLight(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vSmtW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSmtW = uv1;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSmtW;')
      .replace('float lmGlbAo = 1.0;', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.35 * uLmNight);\nfloat lmGlbAo = 1.0;')
      .replace('* lightMapIntensity *', '* lightMapIntensity * vSmtW.x * mix(vec3(1.0, 0.92, 0.82), vec3(0.72, 0.9, 1.0), vSmtW.y) *');
  };
  m.customProgramCacheKey = () => key() + ':smt';
}

function stand(b: MeshBuilder) {
  b.loft(M.far, [lift(ringRect(0, GZ, 5.6, 3.6), GH), lift(ringRect(0, GZ, 3.6, 2.2), GH + 7.5), lift(ringRect(0, GZ, 3.2, 0.6), GH + 9)]);
}

export default defineBuild({
  bake,
  async build(b, lod, ctx) {
    gate(b);
    flanks(b);
    boundary(b);
    southWing(b);
    compound(b);
    fixtures(b);
    // terracotta apron before the gate
    const apron: Vec2[] = [wing(0, 0.3), [-6.2, -1.2], [-6.2, 0], [6.2, 0], NORTH[2], onNorth(0), [onNorth(0)[0] - 0.6, onNorth(0)[1] + 1.4], [0, GF + 2.2], wing(0, -1.2)];
    b.extrude(M.pave, apron, -0.5, 0.06);
    b.detail('high', highDetail);
    b.detail('ultra', ultraDetail);

    const g = await ctx.loadGlb('gopuram.glb', { lightGain: GAIN });
    const m = g?.getObjectByName(`lod${lod}`) as THREE.Mesh | undefined;
    if (!m) { stand(b); return; }
    const mat = m.material as THREE.MeshStandardMaterial;
    for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
    weighLight(mat);
    b.add(m);
    for (const tier of ['high', 'ultra'] as const) {
      const more = g!.getObjectByName(tier) as THREE.Mesh | undefined;
      if (more) b.detail(tier, (d) => { more.material = mat; d.add(more); });
    }
  },
});
