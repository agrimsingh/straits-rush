// Runtime for whole-building Blender bakes: one PBR material over a unique atlas, lit by baked maps.
import { releaseAfterUpload } from '../../../../core/releaseCopy';
import * as THREE from 'three';
import { KTX2Loader } from '../../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../../perf/mem/loaders/trim';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { inflate } from '../decode';
import { HERO_DIR } from '../format';
import type { HeroEntry } from '../format';
import { decodePixels } from '../textures';

export interface BakedEntry {
  /** albedo (rgb, a cutout), surface (normal xy, roughness), light (sqrt of baked radiance), ambient (ao, sky, bounce), env (optional panorama). */
  maps: { albedo: string; surface: string; light: string; ambient: string; env?: string };
  origin: [number, number, number];
  lightMax: number;
  bytes: number;
  /** Gains: night light, light kept on indoors by day, bounce, sky floor. */
  night?: number; day?: number; bounce?: number; sky?: number;
  /** Largest texture edge kept at medium. */
  maxSize?: number;
  /** Radiance at white in the panorama. */
  envMax?: number;
}

export interface BakedHost {
  renderer?: THREE.WebGLRenderer | null; level?: number; shadows?: boolean;
  extend?: (m: THREE.MeshStandardMaterial) => void;
  /** x night, z emission scale. */
  env: THREE.IUniform<THREE.Vector4>;
  cut?: (idx: Uint32Array, pos: Float32Array, origin: number[]) => Uint32Array;
}

interface Header { nv: number; counts: [number, number, number]; lo: number[]; ext: number[]; wide: boolean; shadow?: [number, number] }

export function unpackBaked(raw: Uint8Array) {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (dv.getUint32(0, true) !== 0x454b4142) throw new Error('not a baked mesh');
  const n = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as Header;
  const pos = new Float32Array(h.nv * 3), nrm = new Int8Array(h.nv * 4), uv = new Uint16Array(h.nv * 2), aux = new Uint8Array(h.nv * 4);
  let o = 8 + n;
  for (let i = 0; i < h.nv; i++, o += 20) {
    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = h.lo[a] + (dv.getUint16(o + a * 2, true) / 65535) * h.ext[a]; nrm[i * 4 + a] = dv.getInt8(o + 8 + a); }
    uv[i * 2] = dv.getUint16(o + 12, true); uv[i * 2 + 1] = dv.getUint16(o + 14, true);
    for (let a = 0; a < 4; a++) aux[i * 4 + a] = dv.getUint8(o + 16 + a);
  }
  const layers = h.counts.map((c) => {
    const idx = new Uint32Array(c);
    for (let i = 0; i < c; i++) { idx[i] = h.wide ? dv.getUint32(o, true) : dv.getUint16(o, true); o += h.wide ? 4 : 2; }
    return idx;
  });
  let shadow: { pos: Float32Array; idx: Uint32Array } | null = null;
  if (h.shadow?.[1]) {
    o += (4 - (o % 4)) % 4; const [nv, ni] = h.shadow, base = raw.byteOffset + o;
    shadow = { pos: new Float32Array(raw.buffer.slice(base, base + nv * 12)), idx: new Uint32Array(raw.buffer.slice(base + nv * 12, base + nv * 12 + ni * 4)) };
  }
  return { pos, nrm, uv, aux, layers, shadow };
}

const VERT_PARS = 'attribute vec4 bkAux; varying vec4 vBk; varying vec3 vBkW; varying vec3 vBkN;';
const VERT = 'vBk = bkAux; vBkW = (modelMatrix * vec4(transformed, 1.0)).xyz; vBkN = normalize(mat3(modelMatrix) * objectNormal);';
const PARS = /* glsl */ `
uniform sampler2D bkLight; uniform sampler2D bkAmb; uniform sampler2D bkEnv;
uniform vec4 bkTime; uniform vec4 bkGain; uniform float bkEnvMax;
varying vec4 vBk; varying vec3 vBkW; varying vec3 vBkN;
float bkGlass; float bkOpen; float bkAo; float bkIn;
vec3 bkPanorama(vec3 R, float lod) {
  vec2 q = vec2(atan(R.z, R.x) * 0.15915494 + 0.5, 0.5 - asin(clamp(R.y, -1.0, 1.0)) * 0.31830989);
  vec4 e = textureLod(bkEnv, q, lod);
  return e.rgb * e.rgb * bkEnvMax;
}
`;

const MAIN = /* glsl */ `
{
  vec3 s = texture2D(normalMap, vMapUv).xyz;
  vec3 amb = texture2D(bkAmb, vMapUv).rgb;
  vec3 L = texture2D(bkLight, vMapUv).rgb; L *= L * bkGain.x;
  // frames baked into glazing keep a rough surface and stay opaque
  bkGlass = step(0.01, vBk.y) * (1.0 - smoothstep(0.2, 0.35, s.z)); bkIn = vBk.z; bkAo = amb.r; bkOpen = amb.g;
  roughnessFactor = max(s.z, 0.05); metalnessFactor = vBk.x;
  float on = smoothstep(0.15, 0.6, bkTime.x);
  float keep = max(bkIn * bkGain.y, vBk.w * bkGlass);
  totalEmissiveRadiance = L * max(on, keep);
  diffuseColor.rgb *= mix(0.8, 1.0, bkAo);
#ifdef SR_LIT
  srWetMask = mix(1.0, 0.3, bkGlass) * (1.0 - bkIn); srPuddleMask = 0.3;
  srSkyVis = mix(mix(bkGain.w, 1.0, bkOpen), 1.0, bkGlass * 0.6);
  srIndoorMix = bkIn;
  srAO = bkAo;
  srOwnFixtures = 1.0;
  srBakeMix = 1.0 - bkIn;
  // bounced sky light, in the colour of the current sky
  srLocalIrradiance = (srSkyColor * 0.5 + srHorizonColor * 0.5) * vec3(1.05, 1.0, 0.92) * amb.b * bkGain.z * (1.0 - bkGlass);
#endif
}
`;
const PHYS = /* glsl */ `
material.specularColor = mix(material.specularColor, vec3(min(vBk.y, 0.12)), bkGlass);
material.specularColorBlended = mix(material.specularColorBlended, vec3(min(vBk.y, 0.12)), bkGlass);
material.diffuseContribution *= 1.0 - 0.5 * bkGlass;
`;
const POST = /* glsl */ `
#ifndef SR_LIT
reflectedLight.indirectDiffuse *= bkAo * mix(bkGain.w, 1.0, bkOpen) * (1.0 - bkIn);
totalEmissiveRadiance += diffuseColor.rgb * texture2D(bkAmb, vMapUv).b * 0.3 * bkGain.z * (1.0 - bkTime.x);
reflectedLight.indirectSpecular *= bkAo;
reflectedLight.directDiffuse *= 1.0 - bkIn;
#endif
reflectedLight.directDiffuse *= mix(0.7, 1.0, bkAo);
if (bkGlass > 0.0) {
  reflectedLight.directSpecular /= 1.0 + 4.0 * reflectedLight.directSpecular.g;
  if (bkEnvMax > 0.0) {
    float pc = 0.0;
#ifdef SR_BAKE_API
    pc = srProbeCover(vBkW);
#endif
    vec3 V = normalize(vBkW - cameraPosition), N = normalize(vBkN);
    // each pane leans a little
    vec3 T = normalize(vec3(N.z, 0.0, -N.x) + 1e-4); vec2 cell = floor(vec2(dot(vBkW, T) / 1.8, vBkW.y / 3.0));
    vec2 j = fract(sin(vec2(dot(cell, vec2(12.9898, 78.233)), dot(cell, vec2(39.346, 11.135)))) * 43758.5453) - 0.5;
    N = normalize(N + (T * j.x + vec3(0.0, j.y, 0.0)) * 0.025);
    vec3 R = reflect(V, N);
    float f = vBk.y + (0.9 - vBk.y) * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0) * 0.6;
    vec3 e = bkPanorama(R, 0.5) * mix(1.0, 0.03, bkTime.x);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, e * f * mix(0.6, 1.0, bkOpen), bkGlass * (1.0 - pc));
  }
  // keep reflections of bright sky below the white of the walls
  reflectedLight.indirectSpecular /= 1.0 + bkGlass * 1.2 * max(reflectedLight.indirectSpecular.g, 0.0);
}
#ifdef BK_LEAF
// light passing through leaves
reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * 1.6 + diffuseColor.rgb * 0.12 * (1.0 - bkTime.x) * (1.0 - bkIn);
#endif
`;

const CLEAR_MAIN = /* glsl */ `
diffuseColor = vec4(0.0, 0.0, 0.0, 1.0); roughnessFactor = 0.06; metalnessFactor = 0.0;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
#endif
`;
const CLEAR_OUT = /* glsl */ `
{
  vec3 V = normalize(vBkW - cameraPosition), N = normalize(vBkN); if (dot(N, V) > 0.0) N = -N;
  float c = clamp(dot(-V, N), 0.0, 1.0), f = 0.07 + 0.75 * pow(1.0 - c, 5.0);
  vec3 spec = reflectedLight.indirectSpecular * 1.6 + reflectedLight.directSpecular * 0.3;
  if (bkEnvMax > 0.0) {
    float pc = 0.0;
#ifdef SR_BAKE_API
    pc = srProbeCover(vBkW);
#endif
    spec = mix(bkPanorama(reflect(V, N), 1.0) * f * mix(1.0, 0.05, bkTime.x), spec, pc);
  }
  spec /= 1.0 + max(spec.g, 0.0) * 1.2;
  gl_FragColor = vec4(spec, clamp(vBk.x + f * 0.7, 0.0, 0.9));
}
`;

interface Shared { tex: Record<string, THREE.Texture>; mats: THREE.MeshStandardMaterial[]; bytes: number; n: number }
const cache = new Map<string, Promise<Shared>>();

async function loadMaps(b: BakedEntry, host: BakedHost, max: number): Promise<Shared> {
  let k: KTX2Loader | null = null, bytes = 0; const tex: Record<string, THREE.Texture> = {};
  const aniso = Math.min(8, host.renderer?.capabilities.getMaxAnisotropy() ?? 4);
  try {
    await Promise.all(Object.entries(b.maps).map(async ([key, f]) => {
      const buf = await assetIO.read(HERO_DIR + f); let t: THREE.Texture;
      if (f.endsWith('.ktx2')) {
        if (!k) { k = new KTX2Loader(); if (host.renderer) k.detectSupport(host.renderer); else (k as any).workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false }; }
        const c = await new Promise<THREE.CompressedTexture>((ok, no) => k!.parse(pretrimKtx(buf, max), (x) => ok(x as THREE.CompressedTexture), no));
        let mips = c.mipmaps as { data: Uint8Array; width: number; height: number }[];
        while (mips.length > 1 && Math.max(mips[0].width, mips[0].height) > max) mips = mips.slice(1);
        c.mipmaps = mips; c.image = { width: mips[0].width, height: mips[0].height };
        bytes += mips.reduce((s, m) => s + m.data.byteLength, 0); t = c;
      } else {
        const im = await decodePixels(buf);
        t = new THREE.DataTexture(new Uint8Array(im.data.buffer), im.w, im.h);
        t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; bytes += im.w * im.h * 5.3;
      }
      t.colorSpace = key === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
      if (key === 'env') t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true; tex[key] = releaseAfterUpload(t, 'hero atlases');
    }));
  } finally { (k as KTX2Loader | null)?.dispose(); }
  const uniforms = { bkLight: { value: tex.light }, bkAmb: { value: tex.ambient }, bkEnv: { value: tex.env ?? tex.ambient }, bkTime: host.env,
    bkGain: { value: new THREE.Vector4(b.lightMax * (b.night ?? 1), b.day ?? 0.3, b.bounce ?? 1, b.sky ?? 0.45) }, bkEnvMax: { value: tex.env ? b.envMax ?? 4 : 0 } };
  const make = (layer: number) => {
    const m = layer === 2
      ? new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
      : new THREE.MeshStandardMaterial({ map: tex.albedo, normalMap: tex.surface, ...(layer === 1 ? { alphaTest: 0.45, side: THREE.DoubleSide } : {}) });
    m.name = ['baked', 'baked-cut', 'baked-clear'][layer]; m.userData.pbr = 'own';
    if (layer === 0) m.shadowSide = THREE.FrontSide;
    extendMaterial(m, { id: `hero-baked-${layer}`, order: -10, uniforms, apply: (s) => {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', PARS, 'before');
      if (layer === 2) f = inject(inject(f, 'emissivemap_fragment', CLEAR_MAIN), 'opaque_fragment', CLEAR_OUT);
      else {
        // V runs down the image, so the baked +Y points along -B
        f = f.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.y = -mapN.y; mapN.z = sqrt(max(1.0 - dot(mapN.xy, mapN.xy), 0.05));'));
        // foliage cards keep their authored normals on both sides
        if (layer === 1) f = '#define BK_LEAF\n' + inject(f, 'normal_fragment_begin', 'normal *= faceDirection;');
        f = inject(inject(inject(f, 'emissivemap_fragment', MAIN), 'lights_physical_fragment', PHYS), 'aomap_fragment', POST);
      }
      s.fragmentShader = f;
    } });
    host.extend?.(m);
    return m;
  };
  return { tex, mats: [make(0), make(1), make(2)], bytes, n: 0 };
}

/** Loads one LOD of a baked building. LODs share textures and materials. */
export async function loadBaked(e: HeroEntry, lod: number, buf: ArrayBuffer, host: BakedHost) {
  const b = e.baked!, level = host.level ?? 1;
  const top = level >= 2 ? 4096 : level === 1 ? b.maxSize ?? 2048 : 1024, max = lod === 0 ? top : Math.min(top, lod === 1 ? 1024 : 512);
  const key = `${b.maps.albedo}:${max}`;
  let p = cache.get(key);
  if (!p) { p = loadMaps(b, host, max); cache.set(key, p); p.catch(() => cache.delete(key)); }
  const sh = await p; sh.n++;
  const release = () => { if (--sh.n > 0) return; cache.delete(key); Object.values(sh.tex).forEach((t) => t.dispose()); sh.mats.forEach((m) => m.dispose()); };
  let d: ReturnType<typeof unpackBaked>;
  try { d = unpackBaked(await inflate(buf)); } catch (err) { release(); throw err; }
  const attrs: [string, THREE.BufferAttribute][] = [['position', new THREE.BufferAttribute(d.pos, 3)], ['normal', new THREE.BufferAttribute(d.nrm, 4, true)],
    ['uv', new THREE.BufferAttribute(d.uv, 2, true)], ['bkAux', new THREE.BufferAttribute(d.aux, 4, true)]];
  const group = new THREE.Group(); group.name = `hero:${e.id}:${lod}`; group.position.fromArray(b.origin); group.updateMatrix(); group.matrixAutoUpdate = false;
  const geos: THREE.BufferGeometry[] = []; let tris = 0;
  d.layers.forEach((idx: Uint32Array, i) => {
    if (host.cut) idx = host.cut(idx, d.pos, b.origin);
    if (!idx.length) return;
    const g = new THREE.BufferGeometry(); for (const [n, a] of attrs) g.setAttribute(n, a);
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); geos.push(g); tris += idx.length / 3;
    const mesh = new THREE.Mesh(g, sh.mats[i]); mesh.name = ['hero', 'hero-cut', 'hero-clear'][i]; mesh.matrixAutoUpdate = false; mesh.receiveShadow = i < 2;
    if (i === 1) mesh.castShadow = (host.shadows ?? true) && lod === 0;
    if (i === 2) { mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true; }
    group.add(mesh);
  });
  return { group, tris, shadow: d.shadow, bytes: d.pos.byteLength * 2 + tris * 12 + (lod === 0 ? sh.bytes : 0), signs: [],
    dispose: () => { group.removeFromParent(); geos.forEach((g) => g.dispose()); release(); } };
}
