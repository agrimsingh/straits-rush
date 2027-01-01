/** One material for the whole driver. Per-vertex `surf`: clearcoat, cloth, visor, grain. */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { capLights, adoptMaterial, injectChunk, mergeShaders, patchMaterial } from '../../core/renderBridge';
import { DRIVER_ALBEDO, DRIVER_AO, NO_AO, sharedFarDriver } from '../../racers/_human/material';
import { PHYSICAL_PARS, physical } from '../../core/physical';
import { shadeAwareDriver } from '../../core/inShade';

export interface DriverMaps { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture; detail: THREE.Texture }
export type DriverTier = 'far' | 'near' | 'hero';

export function driverMaterial(maps: DriverMaps | null, tier: DriverTier, o: { iridescence: number; matte: boolean; detail: number }, svc?: MaterialService): THREE.MeshStandardMaterial {
  if (!maps) return shadeAwareDriver(adoptMaterial(new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.7 }), svc));
  const base = { roughness: 1, metalness: 1, map: maps.albedo, normalMap: maps.normal, roughnessMap: maps.orm, metalnessMap: maps.orm, aoMap: maps.orm };
  const rich = tier !== 'far', grain = tier === 'hero';
  const m = rich
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.5, 0.5, 0.5),
      iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 420] })
    : new THREE.MeshStandardMaterial(base);
  m.name = `herodriver-${tier}`;
  const rep = o.detail.toFixed(1), iri = o.iridescence.toFixed(2), coat = o.matte ? '0.0' : '1.0';
  if (!rich && mergeShaders()) { sharedFarDriver(m, true); return shadeAwareDriver(physical(adoptMaterial(m, svc), { ao: m.userData.driverAo, driver: true, paint: 'vSurf.x * (1.0 - step(0.6, roughnessFactor))', fibre: 'vSurf.y' })); }
  patchMaterial(m, {
    id: `herodriver-${tier}-3-${grain ? rep : ''}-${iri}-${coat}`,
    uniforms: grain ? { hdGrain: { value: maps.detail } } : undefined,
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', 'attribute vec4 surf;\nvarying vec4 vSurf;'), 'begin_vertex', 'vSurf = surf;');
      let f = injectChunk(injectChunk(sh.fragmentShader, 'common', `varying vec4 vSurf;\n${grain ? 'uniform sampler2D hdGrain;' : ''}${PHYSICAL_PARS}`), 'lights_physical_fragment', DRIVER_ALBEDO, 'before');
      if (grain) {
        f = injectChunk(f, 'color_fragment', `vec3 hdG = texture2D(hdGrain, vMapUv * ${rep}).rgb;
diffuseColor.rgb *= 1.0 + (hdG.b - 0.5) * 0.3 * vSurf.w;`);
        f = f.replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  mapN.xy = mapN.xy * normalScale + (hdG.xy * 2.0 - 1.0) * 0.3 * vSurf.w;
  normal = normalize(tbn * mapN);
#endif`);
      }
      if (rich) f = injectChunk(f, 'lights_physical_fragment', `
float hdGloss = 1.0 - smoothstep(0.42, 0.6, roughnessFactor);
material.clearcoat = mix(vSurf.x * hdGloss * ${coat}, 0.6, vSurf.z);
material.clearcoatRoughness = clamp(0.025 + (roughnessFactor - 0.2) * 0.6, 0.025, 0.4);
material.iridescence = vSurf.z * ${iri};
material.sheenColor = (diffuseColor.rgb * 0.55 + 0.015) * vSurf.y;
material.specularColor *= mix(1.0, 0.4, vSurf.y);
material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
material.specularF90 *= mix(1.0, 0.3, vSurf.y);`);
      f = f.replace('#include <aomap_fragment>', NO_AO);
      sh.fragmentShader = f;
    },
  });
  return shadeAwareDriver(physical(adoptMaterial(m, svc), { ao: DRIVER_AO, driver: true, paint: 'vSurf.x * (1.0 - step(0.6, roughnessFactor))', fibre: 'vSurf.y' }));
}
