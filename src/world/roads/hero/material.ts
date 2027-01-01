import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO } from '../../../core/assets-io';
import { decodeBC } from '../../engine/assets/textures';

export const HERO_DIR = 'roads/hero/';

const VERT_PARS = /* glsl */ `
attribute vec4 hNrm; attribute vec4 hCol; attribute vec4 hMat;
varying vec2 vHUv; varying vec4 vHCol; varying vec4 vHMat; varying float vHLayer;`;
const VERT = /* glsl */ `
vHUv = uv; vHCol = vec4(pow(hCol.rgb, vec3(2.2)), hCol.a); vHMat = hMat; vHLayer = hNrm.w * 127.0;`;

const FRAG_PARS = /* glsl */ `
uniform highp sampler2DArray hAlb; uniform highp sampler2DArray hSurf; uniform sampler2D hAtlas; uniform float hNight;
varying vec2 vHUv; varying vec4 vHCol; varying vec4 vHMat; varying float vHLayer;`;

const FRAG_SURF = /* glsl */ `
float hL = floor(vHLayer + 0.5);
vec2 hN = vec2(0.0);
float hAO = vHCol.a;
vec2 hDx = dFdx(vHUv), hDy = dFdy(vHUv);
if (hL > 14.5) {
  diffuseColor.rgb = textureGrad(hAtlas, vHUv, hDx, hDy).rgb * 0.9;
  roughnessFactor = 0.35; metalnessFactor = 0.0;
} else {
  vec3 tc = vec3(vHUv, hL);
  vec3 alb = textureGrad(hAlb, tc, hDx, hDy).rgb * 2.0;
  vec3 sf = textureGrad(hSurf, tc, hDx, hDy).rgb;
  // low-frequency grime breaks up the tiling and gathers in occluded corners
  float wear = textureGrad(hSurf, vec3(vHUv * 0.23 + 0.37, 10.0), hDx * 0.23, hDy * 0.23).b - 0.8;
  float grime = textureGrad(hAlb, vec3(vHUv.yx * 0.31 + 0.11, 10.0), hDx.yx * 0.31, hDy.yx * 0.31).g * 2.0;
  float g = hL == 8.0 ? 0.0 : 1.0;
  diffuseColor.rgb = vHCol.rgb * alb * mix(1.0, clamp(grime, 0.6, 1.3), 0.45 * g) * mix(0.82, 1.0, hAO);
  hN = sf.rg * 2.0 - 1.0;
  roughnessFactor = clamp(sf.b + vHMat.r - 0.5 + wear * 1.5 * g, 0.08, 1.0);
  metalnessFactor = vHMat.g;
}
`;
const FRAG_NRM = /* glsl */ `
{
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vHUv), du2 = dFdy(vHUv);
  vec3 p2 = cross(dp2, normal), p1 = cross(normal, dp1);
  vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
  float s = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  normal = normalize(normal + (T * hN.x - B * hN.y) * s);
}`;
const FRAG_EMIT = /* glsl */ `
float hGlow = vHMat.b * 2.0;
totalEmissiveRadiance += diffuseColor.rgb * hGlow * mix(hGlow < 0.9 ? 0.6 : 0.0, hGlow < 0.9 ? 1.3 : 2.2, smoothstep(0.2, 0.7, hNight));
#ifdef SR_LIT
srPuddleMask = 0.0;
#ifdef SR_BAKE_API
srAO = hAO;
#endif
#endif`;
const FRAG_AO = /* glsl */ `
#ifndef SR_BAKE_API
reflectedLight.indirectDiffuse *= hAO; reflectedLight.indirectSpecular *= mix(hAO, 1.0, 0.2);
#endif
reflectedLight.directDiffuse *= mix(1.0, hAO, 0.35);`;

export interface HeroMaterial { material: THREE.MeshStandardMaterial; night: { value: number }; bytes: number }

interface Mip { data: Uint8Array; width: number; height: number }

/** KTX2Loader drops the layer count of raw BC1 containers, so arrays are assembled here. */
function assemble(raw: THREE.CompressedTexture, layers: number, s3tc: boolean): { t: THREE.Texture; bytes: number } {
  const mips = raw.mipmaps as unknown as Mip[], { width, height } = mips[0];
  let t: THREE.Texture, bytes = 0;
  if (s3tc) {
    for (const m of mips) bytes += m.data.byteLength;
    if (layers > 1) t = new THREE.CompressedArrayTexture(mips as any, width, height, layers, raw.format, raw.type);
    else t = raw;
  } else {
    const skip = width > 256 && layers > 1 ? 1 : 0, m = mips[skip], per = m.data.byteLength / layers, out = new Uint8Array(m.width * m.height * 4 * layers);
    for (let i = 0; i < layers; i++) out.set(decodeBC(m.data.subarray(i * per, (i + 1) * per), m.width, m.height, false), i * m.width * m.height * 4);
    t = layers > 1 ? new THREE.DataArrayTexture(out, m.width, m.height, layers) : new THREE.DataTexture(out, m.width, m.height);
    t.generateMipmaps = true; bytes = Math.round((out.byteLength * 4) / 3);
  }
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  return { t, bytes };
}

export async function loadMaterial(renderer: THREE.WebGLRenderer): Promise<HeroMaterial | null> {
  const bufs = await Promise.all(['albedo', 'surface', 'atlas'].map((n) => assetIO.tryRead(`${HERO_DIR}${n}.ktx2`)));
  if (bufs.some((b) => !b)) return null;
  const loader = new KTX2Loader().detectSupport(renderer), s3tc = renderer.extensions.has('WEBGL_compressed_texture_s3tc');
  try {
    let bytes = 0;
    const tex = await Promise.all(bufs.map(async (b) => {
      const layers = Math.max(1, new DataView(b!).getUint32(32, true));
      const raw = await new Promise<THREE.CompressedTexture>((ok, no) => loader.parse(b!, ok, no));
      const r = assemble(raw, layers, s3tc);
      bytes += r.bytes;
      r.t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      r.t.needsUpdate = true;
      return r.t;
    }));
    tex[0].wrapS = tex[0].wrapT = tex[1].wrapS = tex[1].wrapT = THREE.RepeatWrapping;
    tex[0].colorSpace = tex[2].colorSpace = THREE.SRGBColorSpace; tex[1].colorSpace = THREE.NoColorSpace;
    const night = { value: 0 };
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    material.name = 'roads-hero';
    material.userData.pbr = 'own';
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { hAlb: { value: tex[0] }, hSurf: { value: tex[1] }, hAtlas: { value: tex[2] }, hNight: night });
      const add = (src: string, tag: string, code: string) => src.replace(`#include <${tag}>`, `#include <${tag}>\n${code}`);
      sh.vertexShader = add(add(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
      let f = add(sh.fragmentShader, 'common', FRAG_PARS);
      f = add(f, 'metalnessmap_fragment', FRAG_SURF);
      f = add(f, 'normal_fragment_maps', FRAG_NRM);
      f = add(f, 'emissivemap_fragment', FRAG_EMIT);
      sh.fragmentShader = add(f, 'aomap_fragment', FRAG_AO);
    };
    material.customProgramCacheKey = () => 'roads-hero-1';
    return { material, night, bytes };
  } finally { loader.dispose(); }
}
