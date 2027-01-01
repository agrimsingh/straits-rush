// Support for Blender-authored glbs: baked AO, night irradiance and instancing.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { decodeImage } from '../../../engine/assets/textures';
import { CALM_GLSL, landmarkUniforms } from '../material';
import { bakeQuery, fetchLandmarkAsset, parseKtx2 } from './live';

export interface GlbOptions {
  /** Night irradiance on TEXCOORD_1 (TEXCOORD_0 when absent), relative to landmarks/<id>/. One file for all materials or a record by material name. */
  lightmap?: string | Record<string, string>;
  /** Irradiance at white in the lightmap, default 4. */
  lightGain?: number;
  /** Strength of the occlusion map, default 1. */
  aoStrength?: number;
  /** Share of the lightmap also visible by day, 0..1. Default 0. */
  day?: number;
  /** The lightmap holds the complete diffuse lighting, day and night (defines SR_OWN_LIGHTMAP). */
  fullLightmap?: boolean;
  /** false keeps this model out of the shadow caster, e.g. for interiors and railings. */
  castShadow?: boolean;
  /** Merge meshes that share geometry and material into InstancedMeshes. */
  instance?: boolean;
}

const cache = new Map<string, Promise<THREE.Texture | null>>();
function loadLightmap(p: string): Promise<THREE.Texture | null> {
  let t = cache.get(p);
  if (!t) {
    t = (async () => {
      const buf = await fetchLandmarkAsset(p);
      if (!buf) { console.warn(`landmark lightmap missing: ${p}`); return null; }
      let tex: THREE.Texture;
      if (/\.ktx2$/i.test(p)) tex = await parseKtx2(buf);
      else if (/\.hdr$/i.test(p)) { tex = new HDRLoader().createDataTexture(buf); tex.minFilter = tex.magFilter = THREE.LinearFilter; }
      else { tex = await decodeImage(buf, p); tex.colorSpace = THREE.SRGBColorSpace; }
      tex.flipY = false; tex.needsUpdate = true;
      return tex;
    })().catch((e) => { console.warn(`landmark lightmap ${p} failed`, e?.message ?? e); return null; });
    cache.set(p, t);
  }
  return t;
}

export async function loadLightmaps(id: string, o?: GlbOptions): Promise<(mat: string) => THREE.Texture | null> {
  const l = o?.lightmap;
  if (!l) return () => null;
  if (typeof l === 'string') { const t = await loadLightmap(`${id}/${l}`); return () => t; }
  const m = new Map(await Promise.all(Object.entries(l).map(async ([k, f]) => [k, await loadLightmap(`${id}/${f}`)] as const)));
  return (k) => m.get(k) ?? null;
}

const num = (v: unknown, d: number) => (v === undefined || v === null || !isFinite(Number(v)) ? d : Number(v));
const after = (s: string, c: string, code: string) => s.replace(`#include <${c}>`, `#include <${c}>\n${code}\n`);

/** Configure a cloned glb material. Returns true when it installed its own shader patch. */
export function patchGlb(mat: THREE.Material, g: THREE.BufferGeometry, opts?: GlbOptions, side?: THREE.Texture | null): boolean {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial) return false;
  const x = m.userData, q = bakeQuery(), o = opts ?? {};
  if (!opts && !Object.keys(x).some((k) => k.startsWith('lm_'))) return false;
  
  let light = side && (g.attributes.uv1 || g.attributes.uv) ? side : null, gain = o.lightGain ?? 4;
  if (!light && x.lm_light !== undefined && m.emissiveMap) {
    light = m.emissiveMap; gain = o.lightGain ?? num(x.lm_light, 4);
    m.emissiveMap = null; m.emissive.setRGB(0, 0, 0);
  }
  if (m.aoMap) m.aoMapIntensity = num(x.lm_ao, o.aoStrength ?? 1);
  const always = !!x.lm_always;
  if (q?.get('lmbake') === '0') { m.aoMap = null; light = null; }
  if (!light && !always && !m.aoMap) return false;
  if (light) {
    if (light === side && g.attributes.uv1) { light = light.clone(); light.channel = 1; light.needsUpdate = true; }
    m.lightMap = light;
    m.lightMapIntensity = gain * num(q?.get('lmgain'), 1);
  }
  const full = !!light && !!(o.fullLightmap ?? x.lm_full);
  if (full) (m.defines ??= {}).SR_OWN_LIGHTMAP = '';
  const day = (full ? 1 : Math.min(1, Math.max(0, num(x.lm_day, o.day ?? 0)))).toFixed(3);
  const gate = always ? 'uLmGlow * lmCalmGain()' : 'uLmNight * uLmGlow * lmCalmGain()';
  const dbg = q?.get('lmbake');
  const debug = dbg === 'ao' ? 'totalEmissiveRadiance = vec3(lmGlbAo);' : dbg === 'light' ? 'totalEmissiveRadiance = lmGlbIrr * 0.3;' : '';
  m.onBeforeCompile = (sh) => {
    const u = landmarkUniforms;
    Object.assign(sh.uniforms, { uLmNight: u.uLmNight, uLmWet: u.uLmWet, uLmGlow: u.uLmGlow, uLmSharedWet: u.uLmSharedWet, uLmCalm: u.uLmCalm });
    let f = after(sh.fragmentShader, 'common', 'uniform float uLmNight, uLmWet, uLmGlow, uLmSharedWet; uniform vec2 uLmCalm;\n' + CALM_GLSL);
    f = after(f, 'emissivemap_fragment', `{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float k = uLmWet * mix(0.45, 1.0, smoothstep(0.6, 0.95, wn.y)) * step(-0.3, wn.y) * (1.0 - uLmSharedWet);
  diffuseColor.rgb *= 1.0 - 0.35 * k * (1.0 - metalnessFactor);
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.25), k);
  totalEmissiveRadiance *= ${gate};
}
float lmGlbAo = 1.0;
vec3 lmGlbIrr = vec3(0.0);
#ifdef USE_AOMAP
lmGlbAo = clamp((texture2D(aoMap, vAoMapUv).r - 1.0) * aoMapIntensity + 1.0, 0.0, 1.0);
#endif
#ifdef USE_LIGHTMAP
lmGlbIrr = texture2D(lightMap, vLightMapUv).rgb * lightMapIntensity * mix(${day}, ${full ? '1.0' : 'uLmCalm.x'}, uLmNight);
#endif
#ifdef SR_LIT
srLocalIrradiance += lmGlbIrr;
#endif
#ifdef SR_BAKE_API
#ifdef USE_LIGHTMAP
srOwnFixtures = 1.0;
#endif
#endif`);
    // The lightmap is delivered as irradiance above, so drop three's ungated copy.
    f = f.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(/irradiance \+= lightMapIrradiance;/, 'lightMapIrradiance = vec3(0.0);'));
    f = after(f, 'aomap_fragment', `#ifndef SR_LIT
reflectedLight.indirectDiffuse += lmGlbIrr * BRDF_Lambert(material.diffuseContribution) * lmGlbAo;
#endif
reflectedLight.directDiffuse *= mix(1.0, lmGlbAo, 0.35);
${debug ? `reflectedLight.directDiffuse = reflectedLight.directSpecular = reflectedLight.indirectDiffuse = reflectedLight.indirectSpecular = vec3(0.0);\n${debug}` : ''}`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `landmark-glb-1:${gate}:${day}:${debug ? dbg : ''}`;
  return true;
}

function makeInstances(src: THREE.Mesh, mats: THREE.Matrix4[]): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(src.geometry, src.material, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.name = src.name; im.castShadow = src.castShadow; im.receiveShadow = src.receiveShadow;
  im.userData = { ...src.userData, sharedGeometry: true };
  im.computeBoundingSphere(); im.computeBoundingBox();
  return im;
}

/** World matrices of every copy of every mesh below root, relative to root. */
function collect(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), out: { mesh: THREE.Mesh; mats: THREE.Matrix4[] }[] = [];
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || (m as any).isSkinnedMesh) return;
    const base = inv.clone().multiply(m.matrixWorld), mats: THREE.Matrix4[] = [];
    if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { const t = new THREE.Matrix4(); m.getMatrixAt(i, t); mats.push(t.premultiply(base)); }
    else mats.push(base);
    out.push({ mesh: m, mats });
  });
  return out;
}

/** Replace repeated meshes inside a loaded glb with one InstancedMesh per geometry and material. */
export function mergeInstances(root: THREE.Object3D): void {
  const groups = new Map<string, { mesh: THREE.Mesh; mats: THREE.Matrix4[] }[]>();
  for (const e of collect(root)) {
    const m = e.mesh;
    // Mirrored copies need their own winding.
    if (Array.isArray(m.material) || e.mats.some((t) => t.determinant() < 0)) continue;
    const k = m.geometry.uuid + m.material.uuid;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    root.add(makeInstances(g[0].mesh, g.flatMap((e) => e.mats)));
    for (const e of g) {
      for (const c of [...e.mesh.children]) e.mesh.parent!.attach(c);
      e.mesh.removeFromParent();
    }
  }
}

/** Place many copies of a loaded glb module. Returns a group holding one InstancedMesh per source mesh. */
export function instanceGlb(src: THREE.Object3D, matrices: readonly THREE.Matrix4[]): THREE.Group {
  const out = new THREE.Group();
  out.name = src.name || 'instances';
  if (!matrices.length) return out;
  for (const e of collect(src)) out.add(makeInstances(e.mesh, matrices.flatMap((p) => e.mats.map((m) => p.clone().multiply(m)))));
  return out;
}
