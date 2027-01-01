/** Swappable avatar body. The default implementation draws any set in the shared character format. */
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { decodeMesh, pickLod, TINT, type CharacterSet, type CharMesh, type LodName, type TextureSet, type TintName } from '../shared/format';
import { NBONES, PIVOT, type Rig } from './skeleton';

export interface BodyLight { indoor: number; skyVis: number; r: number; g: number; b: number; wet: number }

/** Anything that can wear the locomotion pose. `object` sits at the feet, facing -Z. */
export interface AvatarBody {
  readonly object: THREE.Object3D;
  readonly triangles: number;
  readonly draws: number;
  apply(rig: Rig): void;
  setLight(l: BodyLight): void;
  /** 0 hides the body when the camera is pushed into it. */
  setFade(a: number): void;
  dispose(): void;
}
export type BodyFactory = (ctx: WorldContext, opts: BodyOptions) => Promise<AvatarBody | null>;
export interface BodyOptions { set?: string; look?: string; lod?: LodName; tints?: Partial<Record<TintName, string>> }

let factory: BodyFactory = loadSetBody;
/** Replace how avatar bodies are made, e.g. with another character pipeline. */
export function setBodyFactory(f: BodyFactory | null) { factory = f ?? loadSetBody; }
export const createBody: BodyFactory = (ctx, o) => factory(ctx, o);

const VPARS = /* glsl */ `
attribute vec4 aInfo;
uniform vec3 uTint[8];
uniform vec3 uSway; uniform vec2 uStride; uniform float uFolds;
varying vec4 vInfo; varying vec3 vTint; varying float vH; varying float vFold;
// Folds that pull across the shirt with each stride. Returns (height, d/dx, d/dy).
vec3 avFold(vec3 p) {
  float s = uStride.x, back = p.z > 0.01 ? 1.0 : -1.0;
  float env = smoothstep(0.9, 1.0, p.y) * (1.0 - smoothstep(1.2, 1.32, p.y)) * smoothstep(0.02, 0.09, abs(p.z - 0.01)) * uStride.y;
  float k = 0.0, kx = 0.0, ky = 0.0;
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? 1.0 : -1.0;
    float amt = max(0.0, s * side * back + 0.15) * env;
    vec2 n = normalize(vec2(0.75 * side, 0.66));
    float ph = dot(p.xy, n) * 48.0 + 1.3 * sin(p.x * 17.0 - p.y * 9.0) + float(i) * 1.7 + s * 1.2;
    float w = sin(ph), dw = cos(ph) * 48.0;
    float mask = amt * (0.55 + 0.45 * cos(p.x * 14.0 * side - 0.6));
    k += w * mask; kx += dw * n.x * mask; ky += dw * n.y * mask;
  }
  return vec3(k, kx, ky);
}
`;
const FPARS = /* glsl */ `
uniform sampler2D uOrm; uniform float uHasOrm; uniform vec4 uZone; uniform vec3 uZone2; uniform float uFade;
varying vec4 vInfo; varying vec3 vTint; varying float vH; varying float vFold;
float avIs(float k) { return 1.0 - step(0.5, abs(vInfo.x - k)); }
`;
const FMAP = /* glsl */ `
vec4 avO = uHasOrm > 0.5 ? texture2D(uOrm, vMapUv) : vec4(1.0, 0.62, 0.0, 1.0);
float avSkin = avIs(0.0), avCloth = avIs(1.0), avHair = avIs(2.0), avEye = avIs(3.0);
diffuseColor.rgb *= mix(vec3(1.0), vTint, avO.a);
// Keep fine strands from thinning out in the distance.
#ifdef USE_ALPHATEST
{ vec2 avT = vMapUv * vec2(textureSize(map, 0)); float avM = max(0.0, 0.5 * log2(max(dot(dFdx(avT), dFdx(avT)), dot(dFdy(avT), dFdy(avT))))); diffuseColor.a *= 1.0 + avM * 0.3 * avHair; }
#endif
float avAO = avO.r * (1.0 + vFold * 0.05);
diffuseColor.rgb *= 1.0 + vFold * 0.02;
`;
const FLIGHT = /* glsl */ `
vec3 avN = transpose(mat3(viewMatrix)) * normal;
vec3 avKey = normalize(vec3(0.6, 1.0, 0.45));
float avK = clamp(dot(avN, avKey) * 0.65 + 0.35, 0.0, 1.0);
// Overhead key plus warm light bounced up from the floor.
vec3 avRoom = (vec3(0.3, 0.31, 0.33) + vec3(1.2, 1.17, 1.12) * avK * avK + vec3(0.25, 0.18, 0.12) * clamp(0.5 - avN.y * 0.8, 0.0, 1.0)) * mix(0.75, 1.08, smoothstep(0.0, 1.6, vH));
vec3 avLd = vec3(0.0, 1.0, 0.0), avLc = vec3(0.0);
float avSun = 1.0 - uZone.w;
#ifdef SR_LIT
srWetMask = uZone2.y * 0.6; srPorosity = avCloth > 0.5 ? 0.8 : 0.2; srPuddleMask = 0.0;
srIndoorMix = uZone.w; srSkyVis = uZone2.x; srLocalIrradiance = uZone.rgb * avRoom;
avLd = srLightDir; avLc = srLightColor * srLightIntensity;
#else
totalEmissiveRadiance += diffuseColor.rgb * uZone.rgb * 0.318 * avRoom * avAO;
#if NUM_DIR_LIGHTS > 0
avLd = transpose(mat3(viewMatrix)) * directionalLights[0].direction; avLc = directionalLights[0].color;
#endif
#endif
`;
const FAO = /* glsl */ `
{
  vec3 Vv = normalize(vViewPosition);
  vec3 Lv = normalize((viewMatrix * vec4(avLd, 0.0)).xyz);
  float ndl = dot(normal, Lv), ndv = clamp(dot(normal, Vv), 0.0, 1.0);
#ifdef SR_LIT
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && uZone.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * avN.y) * (1.0 - uZone.w);
  }
#endif
#endif
  vec3 amb = reflectedLight.indirectDiffuse;
  float lit = clamp(dot(reflectedLight.directDiffuse, vec3(0.33)) / max(1e-4, dot(avLc * diffuseColor.rgb, vec3(0.33)) * 0.318 * max(ndl, 0.05)), 0.0, 1.0) * avSun;
  float shade = avSun * (1.0 - lit * smoothstep(0.0, 0.5, ndl));
  // Under a roof, shape the ambient light from above and add warm bounce from the floor.
  vec3 avShape = mix(vec3(1.0), (0.55 + 0.75 * avK) * mix(vec3(1.08, 0.98, 0.9), vec3(1.0), avK) * mix(0.8, 1.05, smoothstep(0.0, 1.5, vH)), uZone2.z);
  amb *= avShape; reflectedLight.indirectDiffuse = amb;
  if (avSkin > 0.5) {
    float wrap = max(0.0, (ndl + 0.5) / 1.5) - max(ndl, 0.0);
    float vis = mix(0.6 * avSun, lit, smoothstep(0.05, 0.35, ndl));
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.5) * avLc * 0.318 * max(wrap, 0.0) * 0.8 * vis * avAO;
    reflectedLight.indirectDiffuse = amb * mix(vec3(0.6, 0.45, 0.42), vec3(1.0), avAO) * mix(1.0, 0.85 + 0.25 * clamp(avN.y * 0.8 + 0.55, 0.0, 1.0), shade);
    reflectedLight.directDiffuse *= mix(1.0, avAO, 0.5);
    reflectedLight.indirectSpecular *= avAO * 0.35; reflectedLight.directSpecular *= 0.5 * avAO;
  } else if (avEye > 0.5) {
    reflectedLight.indirectDiffuse *= avAO; reflectedLight.directDiffuse *= avAO;
    reflectedLight.indirectSpecular *= avAO * 0.6; reflectedLight.directSpecular *= 0.6;
  } else {
    float sky = mix(1.0, 0.68 + 0.48 * clamp(avN.y * 0.8 + 0.55, 0.0, 1.0), shade);
    float avLeg = 1.0 - smoothstep(0.8, 1.0, vH);
    reflectedLight.indirectDiffuse *= avAO * mix(1.0, avAO, max(uZone.w, 0.6 * shade) * (1.0 - 0.8 * avLeg * avCloth)) * mix(sky, 0.9 + 0.15 * clamp(avN.y + 0.5, 0.0, 1.0), avLeg * avCloth * shade);
    reflectedLight.directDiffuse *= mix(1.0, avAO, 0.45);
    reflectedLight.indirectSpecular *= avAO * mix(mix(0.8, 0.3, avCloth), 0.15, avHair);
    reflectedLight.directSpecular *= mix(mix(1.0, 0.4, avCloth), 0.15, avHair) * avAO;
    float rim = pow(1.0 - ndv, 3.0) * avCloth;
    reflectedLight.indirectDiffuse += amb * rim * 0.25 * avAO;
    reflectedLight.directDiffuse += avLc * 0.318 * rim * 0.08 * lit * smoothstep(-0.3, 0.4, ndl) * (diffuseColor.rgb + 0.05);
    if (avHair > 0.5) {
      vec3 T = normalize(mat3(viewMatrix) * vec3(0.2, -1.0, 0.1));
      T = normalize(T - normal * dot(T, normal) * 0.8);
      float th = dot(T, normalize(Lv + Vv));
      reflectedLight.directSpecular += mix(vec3(1.0), diffuseColor.rgb * 4.0, 0.6) * pow(max(0.0, 1.0 - th * th), 6.0) * avLc * 0.003 * lit * avAO * (0.3 + vInfo.w / 255.0);
      reflectedLight.indirectDiffuse *= 0.85 + 0.3 * vInfo.w / 255.0;
    }
  }
}
`;

async function loadTex(ctx: WorldContext, path: string, srgb: boolean): Promise<THREE.Texture> {
  if (/\.ktx2$/i.test(path)) return ctx.assets.texture(path, { srgb, flipY: false });
  const buf = await ctx.assets.binary(path);
  const bmp = await createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

function merge(list: CharMesh[]): THREE.BufferGeometry {
  const n = list.reduce((s, m) => s + m.count, 0), ni = list.reduce((s, m) => s + m.index.length, 0);
  const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 3), uv = new Float32Array(n * 2);
  const j = new Uint8Array(n * 4), w = new Uint8Array(n * 4), info = new Uint8Array(n * 4);
  const idx = n < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  let o = 0, oi = 0;
  for (const m of list) {
    pos.set(m.position, o * 3); uv.set(m.uv, o * 2); w.set(m.weights, o * 4); info.set(m.info, o * 4);
    for (let i = 0; i < m.count; i++) {
      for (let c = 0; c < 3; c++) nrm[(o + i) * 3 + c] = m.normal[i * 4 + c]!;
      for (let c = 0; c < 4; c++) j[(o + i) * 4 + c] = Math.min(NBONES - 1, m.joints[i * 4 + c]!);
    }
    for (let i = 0; i < m.index.length; i++) idx[oi + i] = m.index[i]! + o;
    o += m.count; oi += m.index.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
  return g;
}

const SWAY = 'transformed += uSway * (aInfo.z / 255.0);';
const FOLD_N = 'vec3 avF = uFolds > 0.5 && aInfo.w > 199.5 && aInfo.w < 200.5 ? avFold(position) : vec3(0.0); objectNormal = normalize(objectNormal - vec3(avF.yz, 0.0) * 0.005);';
const FOLD_P = `vFold = avF.x;
if (uFolds > 0.5 && aInfo.w > 199.5 && aInfo.w < 200.5) {
  vec2 out2 = normalize(position.xz - vec2(0.0, 0.01) + 1e-4);
  // Ease the hem off the swinging thigh.
  float swing = max(0.0, -uStride.x * clamp(position.x / 0.1, -1.0, 1.0) * mix(1.0, -0.6, smoothstep(-0.06, 0.08, position.z)));
  float ease = (1.0 - smoothstep(0.9, 1.02, position.y)) * swing * uStride.y * 0.012;
  transformed.xz += out2 * (avF.x * 0.004 + ease);
}`;

export async function loadSetBody(ctx: WorldContext, o: BodyOptions): Promise<AvatarBody | null> {
  const dir = `characters/${o.set ?? 'avatar'}/`;
  const set = await ctx.assets.tryLoad(ctx.assets.json<CharacterSet>(dir + 'set.json'));
  if (!set?.characters?.length) return null;
  const def = set.characters.find((c) => c.id === o.look || c.id === `avatar-${o.look}`) ?? set.characters[Number(o.look) || 0] ?? set.characters[0]!;
  const lod = o.lod ?? 'hero';
  const groups = new Map<string, { meshes: CharMesh[]; tints: THREE.Vector3[] }>();
  await Promise.all(def.parts.map(async (id) => {
    const part = set.parts.find((p) => p.id === id);
    if (!part || part.prop) return;
    const l = pickLod(part, lod);
    if (!l) return;
    const mesh = decodeMesh(await ctx.assets.binary(dir + l.mesh));
    const tints = Array.from({ length: 8 }, () => new THREE.Vector3(1, 1, 1));
    for (const [k, base] of Object.entries(part.tintBase ?? {}) as [TintName, string][]) {
      const want = o.tints?.[k] ?? def.colors?.[k];
      if (!want || want === base) continue;
      const a = new THREE.Color(base), b = new THREE.Color(want);
      tints[TINT[k]]!.set(b.r / Math.max(a.r, 0.01), b.g / Math.max(a.g, 0.01), b.b / Math.max(a.b, 0.01));
    }
    const key = l.tex + '|' + tints.map((t) => t.toArray().join()).join(';');
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { meshes: [], tints }));
    gr.meshes.push(mesh);
  }));
  if (!groups.size) return null;

  const root = new THREE.Group(); root.name = 'avatar';
  const bones = PIVOT.map((p) => { const b = new THREE.Bone(); b.position.set(p[0], p[1], p[2]); root.add(b); return b; });
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  const shared = { uSway: { value: new THREE.Vector3() }, uStride: { value: new THREE.Vector2() }, uFolds: { value: (o.set ?? 'avatar') === 'avatar' ? 1 : 0 }, uZone: { value: new THREE.Vector4() }, uZone2: { value: new THREE.Vector3(1, 0, 0) }, uFade: { value: 1 } };
  const owned: { dispose(): void }[] = [];
  const texCache = new Map<string, Promise<THREE.Texture>>();
  const tex = (f: string, srgb: boolean) => {
    let t = texCache.get(f);
    if (!t) { t = loadTex(ctx, dir + f, srgb).then((x) => { owned.push(x); return x; }); texCache.set(f, t); }
    return t;
  };
  let tris = 0;
  for (const [key, gr] of groups) {
    const ts: TextureSet = set.textures[key.split('|')[0]!]!;
    const [map, normalMap, orm] = await Promise.all([tex(ts.albedo, true), ts.normal ? tex(ts.normal, false) : null, ts.orm ? tex(ts.orm, false) : null]);
    const mat = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 1, metalness: 0 });
    if (normalMap) mat.normalScale.set(1, -1);
    if (ts.alphaTest) mat.alphaTest = ts.alphaTest;
    if (ts.doubleSided) mat.side = THREE.DoubleSide;
    mat.name = 'avatar';
    extendMaterial(mat, {
      id: ts.doubleSided ? 'characters-avatar-cards-v3' : 'characters-avatar-v3',
      uniforms: { ...shared, uTint: { value: gr.tints }, uOrm: { value: orm ?? map }, uHasOrm: { value: orm ? 1 : 0 } },
      apply(s) {
        let v = inject(s.vertexShader, 'common', VPARS);
        v = inject(v, 'beginnormal_vertex', FOLD_N);
        v = inject(v, 'begin_vertex', 'vInfo = aInfo; vTint = uTint[int(aInfo.y + 0.5)]; vH = position.y;' + FOLD_P);
        v = inject(v, 'skinning_vertex', SWAY);
        // Look up shadows a little off the skin, which keeps acne off the face.
        s.vertexShader = inject(v, 'shadowmap_vertex', '#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0\nvSunShadowWorldPosition.xyz += shadowWorldNormal * (aInfo.x < 0.5 || aInfo.x > 2.5 ? 0.03 : 0.012);\n#endif');
        let f = inject(s.fragmentShader, 'common', FPARS);
        f = inject(f, 'map_fragment', FMAP);
        f = inject(f, 'alphatest_fragment', 'if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;');
        f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = avO.g;');
        f = inject(f, 'metalnessmap_fragment', 'metalnessFactor = avO.b;');
        if (ts.doubleSided) f = inject(f, 'normal_fragment_begin', 'normal = normalize(vNormal);');
        f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
        s.fragmentShader = inject(f, 'aomap_fragment', FAO);
      },
    });
    const geo = merge(gr.meshes);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.bind(skel, new THREE.Matrix4());
    mesh.boundingSphere = geo.boundingSphere!.clone();
    mesh.castShadow = !ts.doubleSided; mesh.receiveShadow = true;
    mesh.userData.shadowCascades = 2; mesh.userData.noReflection = true; mesh.userData.reflection = false;
    root.add(mesh);
    owned.push(geo, mat);
    tris += geo.index!.count / 3;
  }
  return {
    object: root, triangles: tris, draws: groups.size,
    apply(r) {
      for (let i = 0; i < NBONES; i++) {
        const b = bones[i]!, p = r.p[i]!, q = r.q[i]!;
        b.position.set(p[0], p[1], p[2]); b.quaternion.set(q[0], q[1], q[2], q[3]);
      }
      shared.uSway.value.set(r.sway[0], r.sway[1], r.sway[2]);
      shared.uStride.value.set(r.stride[0], r.stride[1]);
    },
    setLight(l) { shared.uZone.value.set(l.r, l.g, l.b, l.indoor); shared.uZone2.value.set(l.skyVis, l.wet, Math.min(1, Math.max(l.indoor, (1 - l.skyVis) * 1.4))); },
    setFade(a) { shared.uFade.value = a; root.visible = a > 0.02; },
    dispose() { root.removeFromParent(); for (const d of owned) d.dispose(); skel.dispose(); },
  };
}
