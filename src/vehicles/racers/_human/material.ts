/** One material for the whole racer: cloth, leather, painted shell and mirrored visor. */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { capLights, adoptMaterial, injectChunk, mergeShaders, patchMaterial } from '../../core/renderBridge';
import { shadeAwareDriver } from '../../core/inShade';
import { PHYSICAL_PARS, physical } from '../../core/physical';

export interface Maps { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }

let weave: THREE.DataTexture | null = null;
/** Shared tiling twill texture: rg normal, b shading. */
function weaveMap() {
  if (weave) return weave;
  const N = 128, d = new Uint8Array(N * N * 4), h = new Float32Array(N * N);
  let r = 11; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const jitter = Array.from({ length: 256 }, rnd);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = x >> 3, cy = y >> 3, over = ((cx + cy) & 3) < 2;
    const a = ((over ? x : y) & 7) / 8, b = ((over ? y : x) & 7) / 8;
    h[y * N + x] = Math.sin(a * Math.PI) * 0.8 + Math.sin(b * Math.PI) * 0.2 + (jitter[over ? cx : 64 + cy] - 0.5) * 0.35;
  }
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = 128 - (at(x + 1, y) - at(x - 1, y)) * 110; d[i + 1] = 128 - (at(x, y + 1) - at(x, y - 1)) * 110; d[i + 2] = 150 + h[y * N + x] * 80; d[i + 3] = 255;
  }
  weave = new THREE.DataTexture(d, N, N);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.generateMipmaps = true;
  weave.minFilter = THREE.LinearMipmapLinearFilter; weave.magFilter = THREE.LinearFilter; weave.anisotropy = 4;
  weave.needsUpdate = true; weave.userData.shared = true;
  return weave;
}

/** Occlusion of generated and baked drivers. The shared physical light applies it, so the standard step is skipped. */
export const NO_AO = '#undef USE_AOMAP\n#include <aomap_fragment>\n#define USE_AOMAP';
export const DRIVER_AO = 'texture2D(aoMap, vAoMapUv).r';
export const DRIVER_ALBEDO = 'diffuseColor.rgb = mix(rlPigment(diffuseColor.rgb, 0.95, 0.7), diffuseColor.rgb, step(0.5, metalnessFactor));';
const FAR_TANGENT = /* glsl */`
vec3 dTan = dTangent.xyz;
#ifdef USE_SKINNING
dTan = vec4( skinMatrix * vec4( dTan, 0.0 ) ).xyz;
#endif
vDTan = vec3(1.0, 0.0, 0.0); vDBit = vec3(0.0, 1.0, 0.0);
if (uDriverBaked > 0.5) {
  vDTan = normalize( ( modelViewMatrix * vec4( dTan, 0.0 ) ).xyz );
  vDBit = normalize( cross( vNormal, vDTan ) * dTangent.w );
}`;

/** One program for the distant tiers of generated and baked drivers. Baked ones bring tangents in \`dTangent\`. */
export function sharedFarDriver(m: THREE.MeshStandardMaterial, baked: boolean) {
  m.userData.driverAo = `(${DRIVER_AO} * mix(vSurf.w, 1.0, uDriverBaked))`;
  patchMaterial(m, {
    id: 'driver-far-1',
    uniforms: { uDriverBaked: { value: baked ? 1 : 0 } },
    apply(sh) {
      const head = 'varying vec4 vSurf; varying vec3 vDTan; varying vec3 vDBit;\nuniform float uDriverBaked;';
      let v = injectChunk(sh.vertexShader, 'common', `attribute vec4 surf; attribute vec4 dTangent;\n${head}`);
      v = injectChunk(v, 'begin_vertex', 'vSurf = surf;');
      sh.vertexShader = injectChunk(v, 'normal_vertex', FAR_TANGENT);
      let f = injectChunk(injectChunk(sh.fragmentShader, 'common', head + PHYSICAL_PARS), 'lights_physical_fragment', DRIVER_ALBEDO, 'before');
      f = injectChunk(f, 'normal_fragment_begin', '#ifdef USE_NORMALMAP_TANGENTSPACE\nif (uDriverBaked > 0.5) tbn = mat3( normalize( vDTan ), normalize( vDBit ), normal );\n#endif');
      sh.fragmentShader = f.replace('#include <aomap_fragment>', NO_AO);
    },
  });
}

const farGeos = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The same buffers with the tangents renamed, so three does not build a separate tangent program. */
export function farDriverGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!mergeShaders() || !g.attributes.tangent) return g;
  let o = farGeos.get(g);
  if (!o) {
    o = new THREE.BufferGeometry();
    o.setIndex(g.index);
    for (const k in g.attributes) o.setAttribute(k === 'tangent' ? 'dTangent' : k, g.attributes[k]);
    o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere; o.userData = g.userData;
    farGeos.set(g, o);
  }
  return o;
}

export function humanMaterial(maps: Maps | null, hero: boolean, svc?: MaterialService): THREE.MeshStandardMaterial {
  if (!maps) return shadeAwareDriver(adoptMaterial(new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.6 }), svc));
  const base = { roughness: 1, metalness: 1, map: maps.albedo, normalMap: maps.normal, roughnessMap: maps.orm, metalnessMap: maps.orm, aoMap: maps.orm };
  const m = hero
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 1, sheenRoughness: 0.85, sheenColor: new THREE.Color(0.5, 0.5, 0.5), iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 420] })
    : new THREE.MeshStandardMaterial(base);
  m.name = hero ? 'human-hero' : 'human-far';
  if (!hero && mergeShaders()) { sharedFarDriver(m, false); return shadeAwareDriver(physical(adoptMaterial(m, svc), { ao: m.userData.driverAo, driver: true, paint: 'vSurf.x * (1.0 - step(0.6, roughnessFactor))', fibre: 'vSurf.y' })); }
  patchMaterial(m, {
    id: hero ? 'human-hero-2' : 'human-far-1',
    uniforms: hero ? { humanWeave: { value: weaveMap() } } : undefined,
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', 'attribute vec4 surf;\nvarying vec4 vSurf;'), 'begin_vertex', 'vSurf = surf;');
      let f = injectChunk(injectChunk(sh.fragmentShader, 'common', `varying vec4 vSurf;\n${hero ? 'uniform sampler2D humanWeave;' : ''}${PHYSICAL_PARS}`), 'lights_physical_fragment', DRIVER_ALBEDO, 'before');
      if (hero) {
        f = injectChunk(f, 'color_fragment', `vec3 hWeave = texture2D(humanWeave, vMapUv * 56.0).rgb;\ndiffuseColor.rgb *= mix(1.0, 0.3 + hWeave.b * 0.9, vSurf.y);`);
        f = f.replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  mapN.xy = mapN.xy * normalScale + (hWeave.xy * 2.0 - 1.0) * 0.45 * vSurf.y;
  normal = normalize(tbn * mapN);
#endif`);
      }
      if (hero) f = injectChunk(f, 'lights_physical_fragment', `float hGloss = 1.0 - smoothstep(0.45, 0.6, roughnessFactor);
material.clearcoat = mix(vSurf.x * hGloss, 0.6, vSurf.z);
material.iridescence = vSurf.x * vSurf.z;
material.sheenColor = (diffuseColor.rgb * 0.7 + 0.01) * vSurf.y;
material.specularColor *= mix(1.0, 0.35, vSurf.y);
material.specularF90 *= mix(1.0, 0.35, vSurf.y);`);
      f = f.replace('#include <aomap_fragment>', NO_AO);
      sh.fragmentShader = f;
    },
  });
  return shadeAwareDriver(physical(adoptMaterial(m, svc), { ao: `(${DRIVER_AO} * vSurf.w)`, driver: true, paint: 'vSurf.x * (1.0 - step(0.6, roughnessFactor))', fibre: 'vSurf.y' }));
}
