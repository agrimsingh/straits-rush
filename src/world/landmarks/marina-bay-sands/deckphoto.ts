// Photographic surfaces laid over the modelled SkyPark deck, outside the towers' bake fingerprint.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { extendUber, surface, type MeshBuilder, type Surface } from '../_kit/kit';
import { EV_PARS, evUniforms } from './mbs-ev';
import { HULL_LIGHT_SKIN_CODE, HULL_LIGHT_SKIN_LIT, HULL_LIGHT_SKIN_PARS, HULL_LIGHT_VERTEX } from './hull-light';
import { DECK, ORIGIN, P, R0 } from './layout';
import { loadDeckRooms, MDR_CODE, MDR_LIT, MDR_PARS, MDR_PRE, mdrU } from './mbs-day-rebuild-look';
import { M } from './mats';
import { DAY_LIGHT_CODE, DAY_LIGHT_LIT, DAY_LIGHT_PARS } from './mbs-day-light';

const FILES = { uSpWood: 'wood', uSpPool: 'pool', uSpCafe: 'cafe', uSpClad: 'clad', uSpWall: 'wall', uSpMulch: 'mulch' };
const uniforms: Record<string, THREE.IUniform> = {};
let loading: Promise<void> | undefined;
let skin: Map<Surface, Surface> | undefined;

async function load(name: string) {
  const buf = await assetIO.tryRead(`landmarks/marina-bay-sands/skypark/${name}.webp`);
  if (!buf) return null;
  const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY' });
  const t = new THREE.Texture(img);
  t.name = `skypark-${name}`;
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Load the deck photographs once. If any is missing the deck keeps its drawn surfaces. */
export function loadDeckPhotos(b: MeshBuilder): Promise<void> {
  if (!b.near || !b.atLeast('medium') || typeof createImageBitmap === 'undefined') return Promise.resolve();
  return (loading ??= Promise.all(Object.entries(FILES).map(async ([k, n]) => [k, await load(n)] as const)).then(async (all) => {
    if (all.some(([, t]) => !t)) { for (const [, t] of all) (t?.image as ImageBitmap | undefined)?.close(); return; }
    await loadDeckRooms();
    for (const [k, t] of all) uniforms[k] = { value: t };
    skin = make();
  }).catch((e) => { console.warn('skypark photographs unavailable', e); }));
}

const f = (v: number) => v.toFixed(5);
const [x0, , z0] = P(0, 0, 0), [x1, , z1] = P(0, 1, 0);
const A0 = Math.atan2(z1 - z0, x1 - x0), C = [x0 - (x1 - x0) * R0, z0 - (z1 - z0) * R0];
const PARS = /* glsl */`
${Object.keys(FILES).map((k) => `uniform sampler2D ${k};`).join('\n')}
float spKeep = 0.0;${HULL_LIGHT_SKIN_PARS}${EV_PARS}
const vec2 spCentre = vec2(${f(C[0] + ORIGIN[0])}, ${f(C[1] + ORIGIN[2])});
// Arc coordinates (s, d) of a world position.
vec2 spArc(vec3 p) {
  vec2 q = p.xz - spCentre;
  return vec2((${f(A0)} - atan(q.y, q.x)) * ${f(R0)}, length(q) - ${f(R0)});
}
// Wood tile: 64 boards of 0.15 m, 14 m long. Each group of eight boards slides along to hide repeats.
vec3 spWood(vec2 m, vec2 dx, vec2 dy) {
  vec2 k = 1.0 / vec2(14.0, 9.6);
  vec2 t = m * k;
  float g = floor(m.y / 1.2);
  t.x += lmH(vec2(g, 3.0));
  return textureGrad(uSpWood, t, dx * k, dy * k).rgb;
}
vec3 spTile(sampler2D s, vec2 m, vec2 size, vec2 dx, vec2 dy) { return textureGrad(s, m / size, dx / size, dy / size).rgb; }${DAY_LIGHT_PARS}${MDR_PARS}`;

const CODE = /* glsl */`
int mode = int(lmU0.x + 0.5);
vec2 uv = vLmUv, dx = lmDu1, dy = lmDu2;
vec2 arc = spArc(vLmWorld), ax = dFdx(arc), ay = dFdy(arc);
float h = vLmWorld.y - ${f(DECK + ORIGIN[1])};
vec3 N = lmWorldN;
// Wall coordinates in metres.
vec2 wl = vec2(dot(vLmWorld.xz, normalize(vec2(-N.z, N.x) + 1e-5)), h);
vec2 wm = abs(N.y) > 0.7 ? arc : wl, wx = dFdx(wm), wy = dFdy(wm);
float day = 1.0 - uLmNight, night = 1.15 * smoothstep(0.05, 0.7, uLmNight) * uLmGlow;
vec3 col = vLmColor.rgb, emit = vec3(0.0);
float rough = 0.85, metal = 0.0;
const float wallGain = 1.3;${MDR_PRE}
if (mode == 1) {
  float a = abs(uv.y), fw = max(fwidth(uv.y), 1e-3);
  col = spWood(uv, dx, dy);
  vec3 edge = spTile(uSpClad, vec2(uv.x, a - 4.6), vec2(3.6, 2.8), dx, dy) * 0.4;
  col = mix(col, edge, smoothstep(4.6 - fw, 4.6 + fw, a));
  col *= 1.0 - 0.6 * lmBand(a, 4.6, 0.05, fw);
  float pool = exp(-max(6.0 - a, 0.0) / 3.0) * (0.7 + 0.3 * cos(uv.x * 0.785));
  emit = col * vec3(1.0, 0.75, 0.5) * (0.12 + 0.3 * pool) * night;
} else if (mode == 2) {
  col = spWood(arc, ax, ay);
  emit = col * vec3(1.0, 0.75, 0.5) * 0.12 * night;
} else if (mode == 3) {
  vec3 w1 = spTile(uSpPool, arc, vec2(7.0), ax, ay), w2 = spTile(uSpPool, arc.yx + 3.1, vec2(11.0), ax.yx, ay.yx);
  vec3 w = mix(w1, w2, 0.4);
  emit = w * 0.7 * lmDisplay() * day + w * vec3(0.5, 1.6, 1.8) * night;
  col = w * 0.25;
  rough = 0.12 + 0.4 * clamp(w.g - 0.1, 0.0, 0.3);
  spKeep = 1.0;
  normal = normalize(lmN0 + lmTg * (w.g - 0.13) * 0.5 + lmBt * (w2.g - 0.13) * 0.5);
} else if (mode == 4) {
  vec2 sz = vec2(6.0, lmU0.y);
  vec3 c = spTile(uSpCafe, vec2(uv.x, clamp(h, 0.02, lmU0.y - 0.02)), sz, dx, dy);
  emit = c * 0.9 * lmDisplay() * day + c * vec3(1.2, 0.95, 0.7) * 1.2 * night;
  col = c * 0.15; rough = 0.2; spKeep = 2.0;
} else if (mode == 5) {
  col = spTile(uSpClad, wm, vec2(7.5, 6.4), wx, wy) * wallGain * lmU0.y;
  // After dusk the lift cores keep their cool wash, fading upward.
  float dusk = smoothstep(0.1, 0.7, uLmNight);
  vec3 wash = lmU0.z > 0.0 ? vec3(0.35, 0.39, 0.74) * 0.16 * vLmInfo.y : vec3(1.0, 0.58, 0.28) * 0.12;
  emit = col * wash * night + col * 0.12 * lmDisplay() * day; rough = 0.6;
  if (dusk > 0.0) { lmOcc *= mix(1.0, 0.6, dusk); lmAO *= mix(1.0, 0.6, dusk); }
} else if (mode == 6) {
  col = spTile(uSpWall, wm, vec2(2.2), wx, wy) * wallGain * lmU0.y;
  emit = col * 0.15 * night; rough = 0.85;
} else if (mode == 7) {
  col = spTile(uSpMulch, arc, vec2(2.5), ax, ay) * wallGain;
  emit = col * 0.15 * night; rough = 0.95;
} else if (mode == 8) {
  col = spWood(wm.yx, wx.yx, wy.yx) * wallGain * lmU0.y;
  emit = col * 0.15 * night;
}${DAY_LIGHT_CODE}diffuseColor.rgb = col;
roughnessFactor = rough; metalnessFactor = metal;
totalEmissiveRadiance = emit;
if (mode != 3) normal = lmN0;${MDR_CODE}${HULL_LIGHT_SKIN_CODE}
#ifdef SR_LIT
if (spKeep > 0.0) srWetMask = 0.0;
#endif
`;

const LIT = /* glsl */`
${MDR_LIT}
if (mdK.x > 0.0) {} else if (spKeep == 0.0) { reflectedLight.indirectSpecular *= 0.4; reflectedLight.directSpecular *= 0.4; }
if (spKeep > 0.0) {
  float k = spKeep > 1.5 ? 0.35 : 0.45;
  reflectedLight.indirectSpecular *= k;
  reflectedLight.directSpecular *= spKeep > 1.5 ? 0.2 : 0.6;
}
${DAY_LIGHT_LIT}${HULL_LIGHT_SKIN_LIT}
if (meOpen() > 0.0) {
  float meX = 1.8;
#ifdef SR_LIT
  if (srBound) meX = max(srExposure, 0.5);
#endif
  totalEmissiveRadiance = meHold(totalEmissiveRadiance * meX, 2) / meX;
}`;

function make() {
  const uber = extendUber({ id: 'skypark-photo-glass' /* the name keeps render's concrete layer off */, pars: PARS, code: CODE, lit: LIT, uniforms: { ...uniforms, ...mdrU, ...evUniforms }, wear: false, ...HULL_LIGHT_VERTEX });
  uber.polygonOffset = true; uber.polygonOffsetFactor = -1; uber.polygonOffsetUnits = -2;
  const s = (mode: number, k = 1, core = 0) => surface({ color: 0x808080, roughness: 0.7, variation: 0, grime: 0, realism: 0, params: [mode, k, core], uber });
  return new Map<Surface, Surface>([
    [M.strip, s(1)], [M.tDeckWood, s(2)], [M.tDeckStone, s(2)], [M.pool, s(3)], [M.cafe, s(4, 4)],
    [M.coreBox, s(5, 0.85, 1)], [M.cladding, s(5, 0.9)], [M.curb, s(6, 0.9)], [M.stone, s(6, 0.9)], [M.lawn, s(7)], [M.timber, s(8, 0.8)],
  ]);
}

/** Builds the deck and lays the photographs over it. */
export function skinDeck(b: MeshBuilder, fn: () => void) {
  if (skin) b.overlay('medium', skin, 0.006, fn); else fn();
}

/** Any surface of the photographic skin, once loaded. */
export const deckSkin = () => skin?.get(M.cafe);
