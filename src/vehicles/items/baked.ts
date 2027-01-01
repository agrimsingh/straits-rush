/**
 * Pickups modelled and baked in Blender (tools/vehicles/items/blender/build_pickups.py).
 * Until they load, or where they are missing, the generated models stand in.
 */
import * as THREE from 'three';
import type { AssetLoader, MaterialService } from '../../core/world-types';
import { adoptMaterial, injectChunk, mergeShaders, patchMaterial } from '../core/renderBridge';
import { RIG, type KitResult } from './kit';
import { itemUniforms, patchItems, shareWithBaked, type BakedHalf } from './material';
import { afterSun, pickupSun } from './pickupMaterial';

const DIR = 'vehicles/items/';

interface Geo { verts: number; tris: number; pos: number; nrm: number; tan: number; uv: number; col: number; kind: number; idx: number }
interface Level { size: number[]; body: number[]; half: number; parts: number[][]; solid: Geo; glass: Geo | null }

const models = new Map<string, KitResult>();
const maps = { bAlb: { value: null as THREE.Texture | null }, bOrm: { value: null as THREE.Texture | null }, bNrm: { value: null as THREE.Texture | null } };
let loading: Promise<boolean> | null = null;

export const bakedGeometry = (key: string, lod: 0 | 1, rich: boolean) => models.get(`${key}/${lod ? 'lod1' : rich ? 'rich' : 'lod0'}`);

function geometry(buf: ArrayBuffer, o: number, g: Geo, parts: number[][]) {
  const n = g.verts, kind = new Uint8Array(buf, o + g.kind, n * 4);
  const tan = new Int8Array(buf, o + g.tan, n * 4), snorm = (i: number) => Math.max(tan[i] / 127, -1);
  const pbr = new Float32Array(n * 4), pat = new Float32Array(n * 4), rig = new Float32Array(n * 4), piv = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [x, y, z, tilt] = parts[kind[i * 4 + 2]];
    // The shared program has no attribute to spare, so the tangent also fills unused channels.
    pbr.set([kind[i * 4 + 3] / 255, snorm(i * 4), kind[i * 4 + 1] / 100, snorm(i * 4 + 1)], i * 4);
    pat.set([kind[i * 4], -1, 0, 1], i * 4);
    if (kind[i * 4 + 2]) { rig.set([RIG.spread, tilt, 0, 0], i * 4); piv.set([x, y, z], i * 3); }
    rig[i * 4 + 2] = snorm(i * 4 + 2); rig[i * 4 + 3] = snorm(i * 4 + 3);
  }
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o + g.pos, n * 3), 3));
  b.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o + g.nrm, n * 4), 4, true));
  b.setAttribute('bTanIn', new THREE.BufferAttribute(new Int8Array(buf, o + g.tan, n * 4), 4, true));
  b.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, o + g.uv, n * 2), 2, true));
  b.setAttribute('iCol', new THREE.BufferAttribute(new Uint8Array(buf, o + g.col, n * 4), 4, true));
  b.setAttribute('iPbr', new THREE.BufferAttribute(pbr, 4));
  b.setAttribute('iPat', new THREE.BufferAttribute(pat, 4));
  b.setAttribute('iRig', new THREE.BufferAttribute(rig, 4));
  b.setAttribute('iPiv', new THREE.BufferAttribute(piv, 3));
  b.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + g.idx, g.tris * 3), 1));
  b.computeBoundingBox(); b.computeBoundingSphere();
  b.userData.shared = true;
  return b;
}

/** Decode pickups.bin into model geometry. */
export function parseBaked(buf: ArrayBuffer): Map<string, KitResult> {
  const dv = new DataView(buf), len = dv.getUint32(4, true);
  if (dv.getUint32(0, false) !== 0x5049434b) throw new Error('not a pickup pack');
  const head: Record<string, Record<string, Level>> = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
  const out = new Map<string, KitResult>();
  for (const key in head) for (const lv in head[key]) {
    const L = head[key][lv], solid = geometry(buf, 8 + len, L.solid, L.parts), film = L.glass ? geometry(buf, 8 + len, L.glass, L.parts) : null;
    solid.userData.pickup = 3; solid.userData.body = L.body; solid.userData.half = L.half;
    if (key !== 'guli') solid.boundingSphere!.radius = 2.4;
    out.set(`${key}/${lv}`, { solid, film, size: new THREE.Vector3().fromArray(L.size), tris: L.solid.tris + (L.glass?.tris ?? 0) });
  }
  return out;
}

let full = false;

/**
 * Load the baked set once. `rich` (high and ultra) takes the full 2048 px maps; otherwise two
 * smaller maps of about 7 MB on the GPU. Resolves false when the set is unavailable.
 */
export function loadBakedPickups(assets?: AssetLoader, rich = false): Promise<boolean> {
  if (!assets || typeof document === 'undefined') return Promise.resolve(false);
  return (loading ??= (async () => {
    try {
      const tex = (n: string, srgb: boolean) => assets.texture(`${DIR}${n}.jpg`, { srgb, flipY: true });
      const [buf, a, o, n] = await Promise.all([assets.binary(`${DIR}pickups.bin`), tex(rich ? 'albedo' : 'albedo-m', true), tex(rich ? 'orm' : 'data-m', false), rich ? tex('normal', false) : null]);
      for (const t of [a, o, n]) if (t) t.userData.shared = true;
      maps.bAlb.value = a; maps.bOrm.value = o; maps.bNrm.value = n; full = rich;
      for (const [k, g] of parseBaked(buf)) models.set(k, g);
      if (!full && mergeShaders()) shareWithBaked(HALF);
      return true;
    } catch (e) {
      console.warn('baked pickups unavailable', e);
      return false;
    }
  })());
}

const VPARS = /* glsl */`
attribute vec4 iCol; attribute vec4 iPbr; attribute vec4 iPat; attribute vec4 iRig; attribute vec3 iPiv;
attribute vec4 iA; attribute vec4 iB; attribute vec4 bTanIn;
varying vec4 bC; varying vec4 bU; varying vec4 bI; varying vec4 bT; varying vec2 bY;
`;
// bY: height, distance across a vane. bU: uv, kind, emission. bI: glow, seed, grounded half height, icon flag. bT: view-space tangent.
const VDEFORM = /* glsl */`
vec3 bPos = vec3(position); vec3 bTan = bTanIn.xyz;
mat4 bM = modelMatrix;
#ifdef USE_INSTANCING
bM = bM * instanceMatrix;
#endif
if (iRig.x > 0.5 && iA.x > 0.0) {
  float c = cos(iRig.y * iA.x), s = sin(iRig.y * iA.x);
  mat3 R = mat3(1, 0, 0, 0, c, s, 0, -s, c);
  bPos = R * bPos + iPiv * iA.x; objectNormal = R * objectNormal; bTan = R * bTan;
}
if (iPat.x > 3.5 && iPat.x < 4.5) {
  // The glass ball magnifies the vanes inside it, more the deeper they lie.
  vec3 V = normalize(transpose(mat3(bM)) * (cameraPosition - bM[3].xyz));
  float z = dot(bPos, V);
  vec3 side = bPos - V * z;
  // Far off the twist swells a little so its colour carries.
  float grow = 1.0 + 0.35 * (0.27 - z) + 0.12 * smoothstep(4.0, 20.0, distance(cameraPosition, bM[3].xyz));
  side *= grow;
  // Ease the outer ends inward so they stay round and inside the glass.
  float lim = sqrt(max(0.0, 0.064 - z * z)), q = length(side) / max(lim, 1e-4);
  float eased = q < 0.7 ? q : 0.7 + 0.3 * (1.0 - exp((0.7 - q) / 0.3));
  bPos = V * z + side * (eased / max(q, 1e-4));
}
`;
const VMAIN = /* glsl */`
bC = iCol;
bU = vec4(uv, iPat.x, iPbr.z);
bI = vec4(iB.x, iA.w, iB.w, iA.z);
bT = vec4(mat3(viewMatrix) * mat3(bM) * bTan, bTanIn.w);
bY = vec2(position.y, iPbr.x);
`;
const FPARS = /* glsl */`
varying vec4 bC; varying vec4 bU; varying vec4 bI; varying vec4 bT; varying vec2 bY;
uniform sampler2D bAlb; uniform sampler2D bOrm; uniform sampler2D bNrm; uniform vec4 iLook; uniform float iTime;
`;

const FSURF = /* glsl */`
int kind = int(bU.z + 0.5);
vec3 alb = texture2D(bAlb, bU.xy).rgb;
vec3 orm = texture2D(bOrm, bU.xy).rgb;
float ao = orm.r, rgh = orm.g;
#ifdef BAKED_FULL
float mtl = orm.b;
#else
float mtl = kind == 1 ? 1.0 : 0.0;
#endif
float grounded = step(0.001, bI.z), above = bY.x + bI.z;
vec3 vane = alb;
if (kind == 4) { alb = vec3(0.1); rgh = 0.3; ao = 1.0; }
else if (grounded > 0.0 && kind != 1) {
  // Light road dust low on the body.
  float dust = (1.0 - smoothstep(0.0, 0.14, above)) * 0.22;
  alb = mix(alb, vec3(0.2, 0.18, 0.15), dust); rgh = mix(rgh, 0.6, dust * 1.5);
  ao *= mix(0.6, 1.0, smoothstep(0.0, 0.25, above));
}
diffuseColor.rgb = min(alb, vec3(0.85 + 0.15 * mtl)) * mix(0.7, 1.0, ao);
roughnessFactor = clamp(rgh, 0.06, 1.0);
metalnessFactor = mtl;
`;
const FNORM = /* glsl */`
vec3 bTanV = normalize(bT.xyz - normal * dot(normal, bT.xyz) + 1e-6);
#ifdef BAKED_FULL
{
  vec3 tn = texture2D(bNrm, bU.xy).xyz * 2.0 - 1.0;
  vec3 T = normalize(bT.xyz - normal * dot(normal, bT.xyz) + 1e-6);
  vec3 Bt = cross(normal, T) * bT.w;
  normal = normalize(T * tn.x + Bt * tn.y + normal * max(tn.z, 0.2));
}
#endif
#ifdef SR_LIT
srPuddleMask = 0.0; srWetMask = 0.3;
#endif
`;
const FLIGHT = /* glsl */`
reflectedLight.indirectDiffuse *= ao;
reflectedLight.indirectSpecular *= ao * ao;
reflectedLight.directSpecular *= ao;
{
  vec3 V = geometryViewDir;
  float dist = length(vViewPosition), night = iLook.w, gain = iLook.x;
  vec3 amb = irradiance * RECIPROCAL_PI, sun = pSunC * RECIPROCAL_PI;
  float nv = saturate(abs(dot(nonPerturbedNormal, V)));
  float farK = smoothstep(8.0, 40.0, dist);
  if (kind == 4) {
    // Translucent coloured glass, faintly luminous as the design asks.
    float lamp = min(dot(max(reflectedLight.directDiffuse - gSunD, 0.0), vec3(3.33)) / max(gain, 1e-3), 1.0) * night;
    float wrap = 0.4 + 0.6 * abs(dot(normal, pSunL));
    float near = smoothstep(3.0, 12.0, length(vViewPosition));
    // Glass seen edge-on holds deeper colour.
    float shade = 0.75 + 0.35 * nv;
    // Deepen colour without pushing gold toward red.
    vec3 deep = max(mix(vec3(dot(vane, vec3(0.333))), vane, 1.2), 0.0);
    deep = mix(deep * deep * 1.3, deep, 0.5 + 0.5 * nv);
    float gold = step(deep.g, deep.r) * step(deep.b, deep.r);
    deep.g = mix(deep.g, max(deep.g, deep.r * 0.3), gold);
    // The core is dense; toward the thin edge light passes through and the colour opens up.
    float edge = smoothstep(0.35, 1.0, bY.y) * (1.0 - 0.6 * near);
    deep = mix(deep * 0.7, deep * 1.15 + 0.03, (edge * 0.8 + 0.2) * (1.0 - night));
    reflectedLight.directDiffuse = deep * sun * wrap * (0.6 + 0.25 * edge) * shade;
    reflectedLight.indirectDiffuse = deep * amb * 0.9 * shade;
    reflectedLight.directSpecular *= 0.3; reflectedLight.indirectSpecular *= 0.3;
    if (bI.w > 1.5) { reflectedLight.directDiffuse *= 0.35; reflectedLight.indirectDiffuse *= 0.4; reflectedLight.indirectSpecular *= 0.3; deep *= mix(deep * 1.3, vec3(0.8), gold); near = 0.6; }
    totalEmissiveRadiance += deep * shade * (0.25 + 0.3 * near + 0.3 * farK + 0.4 * night + 0.5 * lamp * (1.0 - 0.5 * bY.y)) * gain * bI.x;
  } else if (kind == 3) {
    float pulse = 0.85 + 0.15 * sin(iTime * 2.5 + bI.y * 10.0);
    totalEmissiveRadiance += vane * bU.w * pulse * (0.45 + 0.8 * farK + 1.2 * night) * gain * bI.x;
  } else {
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float side = 1.0 - abs(dot(normal, upV));
    if (kind == 0 || kind == 6) {
      vec3 H = normalize(pSunL + V);
      reflectedLight.directSpecular += pSunC * pow(saturate(dot(normal, H)), 1200.0) * 2.0 * ao * step(0.0, dot(normal, pSunL));
      // Fired glaze mirrors bright openings in the surroundings as narrow upright streaks.
      vec3 rw = transpose(mat3(viewMatrix)) * reflect(-V, normal);
      float az = atan(rw.z, rw.x);
      float w = mix(0.05, 0.14, farK) + rgh * 0.2;
      float a1 = abs(sin(az - 0.6)), a2 = abs(sin(az + 0.9));
      float streak = (1.0 - smoothstep(w * 0.3, w, a1)) + 0.45 * (1.0 - smoothstep(w, w * 2.5, a2));
      streak *= smoothstep(-0.3, 0.15, rw.y) * (1.0 - smoothstep(0.45, 0.8, rw.y)) * smoothstep(0.7, 0.95, side);
      reflectedLight.indirectSpecular += (amb * 0.6 + sun * 0.15) * streak * (0.4 + 0.6 * pow(1.0 - nv, 1.5)) * ao * (1.0 - 0.6 * night) * (1.0 - 0.5 * farK);
    }
    reflectedLight.indirectDiffuse += material.diffuseContribution * sun * max(dot(upV, pSunL), 0.0) * 0.06 * side * grounded * ao;
    if (kind == 1) {
      // Brushed brass: a streak stretched across the brushing, broken up by the baked grain.
      vec3 H = normalize(V + normalize(pSunL + upV * 0.8));
      float near0 = smoothstep(4.0, 14.0, dist);
      float th = dot(bTanV, H);
      float grain = 0.5 + saturate((rgh - 0.2) * 4.0);
      #ifndef BAKED_FULL
      grain *= 0.7 + 0.6 * saturate((orm.b - 0.4) * 5.0);
      #endif
      float sheen = exp(-th * th * 10.0) + 0.8 * exp(-th * th * 60.0);
      reflectedLight.indirectSpecular += vane * vane * 1.4 * sheen * grain * (amb * 0.7 + sun * 0.15) * ao * (1.0 - 0.7 * near0);
    }
    float rim = pow(1.0 - nv, 3.0);
    vec3 rc = mix(vec3(1.0, 0.97, 0.92), clamp(vane * 2.0, 0.0, 1.0), 0.5);
    totalEmissiveRadiance += rc * rim * (0.03 + 0.3 * farK) * iLook.y * ao;
    // Cream bands hold their brightness against backlight and after dark.
    float band = kind == 6 ? 1.0 : 0.0;
    totalEmissiveRadiance += vane * (night * (0.3 + 0.25 * band) + 0.08 * farK + 0.1 * band + max(bI.x - 1.0, 0.0) * 0.25) * gain * ao;
  }
}
`;

const GSURF = /* glsl */`
diffuseColor.rgb = vec3(0.6); roughnessFactor = 0.06; metalnessFactor = 0.0;
`;
const GOUT = /* glsl */`
{
  vec3 V = geometryViewDir, N = nonPerturbedNormal;
  float nv = saturate(dot(N, V)), night = iLook.w, gain = iLook.x;
  float farK = smoothstep(8.0, 40.0, length(vViewPosition));
  vec3 amb = irradiance * RECIPROCAL_PI, sun = pSunC * RECIPROCAL_PI;
  float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  // What the ball lens shows of the surroundings behind it.
  vec3 I = -V, g1 = refract(I, N, 0.66), ex = N - 2.0 * dot(N, g1) * g1;
  vec3 rd = refract(g1, -ex, 1.0 / 0.66);
  if (dot(rd, rd) < 0.1) rd = reflect(g1, -ex);
  rd = normalize(mix(g1, rd, 0.7));
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  vec3 tr = getIBLRadiance(-rd, rd, 0.03);
  #else
  vec3 tr = vec3(0.25);
  #endif
  #ifdef SR_LIT
  tr = tr * srSkyVis * (1.0 - srIndoorMix) + srLocalIrradiance * RECIPROCAL_PI;
  #ifdef SR_PROBES
  if (SR_PR0.x > 0.5) { vec3 wd = transpose(mat3(viewMatrix)) * rd; vec4 pr = srProbeSample(srWorld, wd, wd, 0.05); tr = mix(tr, pr.rgb, pr.a); }
  #endif
  #endif
  float around = dot(amb + sun * 0.25, vec3(0.333)) + 1e-4, tl = dot(tr, vec3(0.333)) + 1e-4;
  tr *= min(0.8, around * 1.3 / tl);
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 road = vec3(0.09, 0.088, 0.085) * (amb + sun * max(dot(upV, pSunL), 0.0) * 0.6);
  tr = mix(tr, road, smoothstep(0.05, -0.25, dot(rd, upV)) * step(0.001, bI.z) * 0.85);
  // Clear in the middle where the vanes show through; the outer glass bends the view away.
  float outer = 1.0 - smoothstep(0.6, 0.9, nv);
  float body = mix(0.08, 0.7, outer);
  vec3 tint = mix(vec3(0.35, 0.45, 0.42), vec3(0.9, 0.97, 0.95), smoothstep(0.1, 0.7, nv));
  // Keep the glass over the twist clear, and darken the lower rim so distant marbles hold an edge.
  float near = smoothstep(3.0, 12.0, length(vViewPosition));
  body = mix(body, mix(0.04, 0.6, 1.0 - smoothstep(0.45, 0.7, nv)), near);
  float low = (1.0 - smoothstep(0.3, 0.62, nv)) * (0.4 + 0.6 * smoothstep(0.3, -0.6, dot(N, upV))) * (0.35 + 0.65 * near);
  // On a transparent icon the glass needs a body of its own.
  float icon = step(1.5, bI.w);
  body = mix(body, mix(0.15, 0.8, 1.0 - smoothstep(0.3, 0.7, nv)), icon);
  vec3 col = tr * tint * body * (1.0 - F) * (1.0 - 0.7 * low);
  col = mix(col, vec3(0.04, 0.2, 0.26) * body + col * 0.3, icon);
  body = max(body, low * 0.75);
  float caus = pow(saturate(dot(N, normalize(-pSunL + V * 0.6))), 10.0);
  col += (sun * 0.4 + amb * 0.5) * vec3(0.75, 1.0, 0.95) * caus;
  // Sky highlight that survives in shade.
  float sky = saturate(dot(N, normalize(vec3(0.35, 0.55, 0.75))));
  col += vec3(1.0) * (smoothstep(0.9965, 0.998, sky) * 3.0 + pow(sky, 200.0) * 0.3) * gain * (1.0 - 0.6 * night);
  col += reflectedLight.indirectSpecular * mix(0.85, 0.4, max(icon, near * 0.6)) + min(reflectedLight.directSpecular, vec3(30.0 * gain));
  float ph = fract(iTime + bI.y * 3.7), gl = smoothstep(0.0, 0.06, ph) * smoothstep(0.2, 0.06, ph);
  float g = saturate(dot(N, normalize(vec3(-0.4, 0.5, 0.75))));
  col += vec3(1.0, 0.97, 0.92) * pow(g, mix(400.0, 60.0, farK)) * gl * (6.0 + 10.0 * farK) * gain;
  col += vec3(0.1, 0.6, 0.55) * (0.1 + 0.9 * outer) * (0.05 * farK + 0.06 * night) * gain * bI.x * (1.0 - low);
  gl_FragColor = vec4(col, clamp(1.0 - (1.0 - body) * (1.0 - F), 0.0, 1.0));
}
`;

function vert(sh: THREE.WebGLProgramParametersWithUniforms) {
  let v = injectChunk(sh.vertexShader, 'common', VPARS);
  v = injectChunk(v, 'beginnormal_vertex', VDEFORM);
  sh.vertexShader = injectChunk(v, 'begin_vertex', 'transformed = bPos;\n' + VMAIN);
}
const uniforms = () => ({ iLook: itemUniforms.iLook, iTime: itemUniforms.iTime, pSun: pickupSun, ...maps });

const HALF: BakedHalf = {
  deform: VDEFORM, out: VMAIN, surf: FSURF, norm: FNORM, sun: 'vec3 gSunD = reflectedLight.directDiffuse;', light: FLIGHT,
  glassSurf: GSURF, glassOut: GOUT, maps: { bAlb: maps.bAlb, bOrm: maps.bOrm },
};

let solidMat: THREE.MeshStandardMaterial | null = null, glassMat: THREE.MeshStandardMaterial | null = null;

export function bakedMaterial(svc?: MaterialService): THREE.MeshStandardMaterial {
  if (solidMat) return solidMat;
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  m.name = 'pickups-baked';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '', ...(full ? { BAKED_FULL: '' } : {}) };
  m.userData.pbr = 'own';
  const own = { id: full ? 'pickups-baked-2f' : 'pickups-baked-2', uniforms: uniforms(), apply: (sh: THREE.WebGLProgramParametersWithUniforms) => {
    vert(sh);
    let f = injectChunk(sh.fragmentShader, 'common', FPARS);
    f = injectChunk(f, 'metalnessmap_fragment', FSURF);
    f = injectChunk(f, 'emissivemap_fragment', FNORM);
    f = afterSun(f, 'vec3 gSunD = reflectedLight.directDiffuse;');
    sh.fragmentShader = injectChunk(f, 'aomap_fragment', FLIGHT);
  } };
  // The full maps belong to high and ultra, whose near items use the richer program.
  if (!full && mergeShaders()) {
    shareWithBaked(HALF);
    patchItems(m, own, false, true);
    return (solidMat = adoptMaterial(m, svc, { wettable: 0.3 }, true));
  }
  patchMaterial(m, own);
  return (solidMat = adoptMaterial(m, svc, { wettable: 0.3 }));
}

export function bakedGlassMaterial(svc?: MaterialService): THREE.MeshStandardMaterial {
  if (glassMat) return glassMat;
  const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.name = 'pickups-glass';
  m.userData.pbr = 'own';
  const own = { id: 'pickups-glass-2', uniforms: uniforms(), apply: (sh: THREE.WebGLProgramParametersWithUniforms) => {
    vert(sh);
    let f = injectChunk(sh.fragmentShader, 'common', FPARS);
    f = injectChunk(f, 'metalnessmap_fragment', GSURF);
    f = afterSun(f, '');
    sh.fragmentShader = injectChunk(f, 'opaque_fragment', GOUT);
  } };
  if (!full && mergeShaders()) {
    // Take the film's setup; the shared program culls back faces and keeps the glass dry itself.
    shareWithBaked(HALF);
    m.side = THREE.DoubleSide; m.forceSinglePass = true;
    m.userData.__adopted = m.userData.shared = true;
    patchItems(m, own, true, true);
    return (glassMat = m);
  }
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
  patchMaterial(m, own);
  return (glassMat = adoptMaterial(m, svc, { wettable: 0 }));
}
