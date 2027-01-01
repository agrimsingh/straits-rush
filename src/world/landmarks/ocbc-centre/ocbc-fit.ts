// Surfaces of OCBC Centre fitted to photographs: the real sun screen and glazing rectified from a licensed
// photograph, tones measured across several photographs, and a generated banking hall.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { F, FLOORS, FRAME, HALL, TIERS, TW } from './plan';

const W = 2048, H = 1536;
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;

type V4 = [number, number, number, number];
/** Gains fitted so that rendered tones match those measured in photographs of the tower. */
const LOOK: V4[] = [
  [1.0, 0.95, 1.3, 0.95],   // 0 on, band gain, glass gain, sky visibility of the screen
  [0.9, 0.55, 1.0, 0.0],    // 1 fin gain, inner faces, soffit, unused
  [0.9, 1.2, 0.8, 1.2],     // 2 granite gain, panel contrast, mottling, form
  [1.02, 1.0, 0.99, 0.15],  // 3 granite tint, scan kept
  [0.36, 1.0, 0.15, 1.1],   // 4 hall gain, unused, mirror, red gain
  [1.2, 230, 0.3, 0.0],     // 5 glass contrast, distance beyond which the screen is drawn flat, sun on glass, sheen
  [0.97, 1.0, 1.05, 1.1],   // 6 band tint, shade in the gaps
  [0.0, 1.0, 0.0, 0.8],     // 7 unused, slot, unused, hall saturation
  [0.6, 0.08, 1.0, 0.5],    // 8 granite bake floor, fin half width far, filter width, parallax far
  [0.85, 0.8, 0.15, 0.03],  // 9 gain of the flat screen, pane variation, office lights by day, red lift
  [1.25, 0.6, 0.1, 1.0],    // 10 glass gain far, reflection gain, red green/blue, reveal gain
  [0.3, 0.0, 0.8, 1.1],     // 11 shade at the head of each opening, unused, lamp threshold, glass gain near
];
export const fitUniforms = {
  uFit: { value: blank as THREE.Texture },
  uFitK: { value: LOOK.map((v, i) => new THREE.Vector4(i ? v[0] : 0, v[1], v[2], v[3])) },
};

let loading: Promise<void> | undefined;
/** Load the atlas once. Without it the earlier surfaces are drawn. */
export function loadFit(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/ocbc-centre/ocbc-fit.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'ocbc-centre-fit';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 16; t.needsUpdate = true;
      fitUniforms.uFit.value = t;
      fitUniforms.uFitK.value[0].x = 1;
    } catch (e) { console.warn('ocbc-centre fitted atlas unavailable', e); }
  })());
}

const g = (v: number) => v.toFixed(4);
const rect = (x: number, y: number, w: number, h: number) => `vec4(${[x / W, y / H, w / W, h / H].map((v) => v.toFixed(6)).join(', ')})`;
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);
const [T0, T1, T2] = TIERS;
const lin = (hex: number) => { const c = new THREE.Color(hex); return `vec3(${g(c.r)}, ${g(c.g)}, ${g(c.b)})`; };

export const FIT_PARS = /* glsl */`
uniform sampler2D uFit;
uniform vec4 uFitK[12];
const vec4 FIT_GA = ${rect(16, 16, 704, 896)}, FIT_GB = ${rect(736, 16, 704, 896)};
const vec4 FIT_STONE = ${rect(16, 944, 512, 512)}, FIT_MOT = ${rect(560, 944, 192, 512)};
const vec4 FIT_HALL = ${rect(784, 944, 1024, 400)}, FIT_REFL = ${rect(784, 1364, 1024, 160)};
const vec3 FIT_BAND = ${lin(0xc4c4c1)}, FIT_GRANITE = ${lin(0xb3aca2)};
const vec2 FIT_EDGE = 3.0 / vec2(${g(W)}, ${g(H)});
// Weight of the fitted response, its gain on ambient and on direct light, and light added after shading.
float fitK = 0.0, fitSpec = 1.0;
vec3 fitAmb = vec3(1.0), fitDir = vec3(1.0), fitAdd = vec3(0.0);
vec3 fitAt(vec4 r, vec2 t, vec2 dx, vec2 dy) {
  vec2 m = FIT_EDGE / r.zw;
  return textureGrad(uFit, r.xy + clamp(t, m, 1.0 - m) * r.zw, dx * r.zw, dy * r.zw).rgb;
}
vec3 fitTile(vec4 r, vec2 uv, vec2 dx, vec2 dy) {
  vec2 s = vec2(1.0, -1.0);
  return textureGrad(uFit, r.xy + fract(uv * s) * r.zw, dx * s * r.zw, dy * s * r.zw).rgb;
}
float fitTier(float y) { return y < ${g(T1 - 2)} ? 0.0 : y < ${g(T2 - 2)} ? 1.0 : 2.0; }
// Granite cladding: tall narrow panels with fine joints and gentle differences of tone.
vec3 fitStone(vec2 p, vec2 dx, vec2 dy) {
  vec3 a = fitTile(FIT_STONE, p / 7.2, dx / 7.2, dy / 7.2) * 2.0;
  vec2 ms = vec2(9.6, 57.6);
  float b = fitTile(FIT_MOT, p / ms, dx / ms, dy / ms).g * 2.0;
  return FIT_GRANITE * uFitK[3].rgb * uFitK[2].x * mix(vec3(1.0), a, uFitK[2].y) * mix(1.0, b, uFitK[2].z);
}
vec3 fitGlass(vec2 f, float i, float side, vec2 dx, vec2 dy) {
  float row = floor(f.y * ${g(FLOORS)});
  float fy = fract(f.y * ${g(FLOORS)});
  vec2 t = vec2(f.x, 1.0 - (row + 0.08 + 0.84 * fy) / ${g(FLOORS)});
  if (mod(i + side, 2.0) > 0.5 && i > 1.5) t.x = 1.0 - t.x;
  vec3 c = fitAt(mod(i + side, 2.0) < 0.5 ? FIT_GA : FIT_GB, t, dx, dy);
  const vec3 M = vec3(0.101, 0.118, 0.141);
  c = max(M + (c - M) * uFitK[5].x, vec3(0.0));
  // runs of offices differ in tone, as blinds and lights do in the photographs
  float px = f.x * 22.0, grp = floor(px / 4.0 + lmH(vec2(row, i)) * 3.0);
  float r = lmH(vec2(grp + i * 17.0, row + side * 31.0)), r2 = lmH(vec2(floor(px) + i * 7.0, row + 3.0));
  float aa = 1.0 - smoothstep(0.01, 0.03, max(length(dx), length(dy)));
  c *= 1.0 + ((r - 0.5) * 0.7 + (r2 - 0.5) * 0.25) * uFitK[9].y * aa;
  // a pale blind drawn partway in some rooms
  float blind = step(0.86, r) * smoothstep(0.35, 0.45, fy) * aa;
  c = mix(c, vec3(0.2, 0.2, 0.2), blind * 0.6 * min(uFitK[9].y, 1.0));
  return c;
}
`;

/** Before the facade is shaded. */
export const FIT_LAYOUT = /* glsl */`
if (uFitK[0].x > 0.5 && uLmNight < 1.0) {
  if (fTag > 0.5 && fTag < 1.5) { F6.x = 0.0; }
}
`;

export const FIT_POST = /* glsl */`
if (uFitK[0].x > 0.5 && uLmNight < 1.0) {
  float day = 1.0 - uLmNight;
  vec2 lp = oLocal();
  float y = vLmWorld.y - 4.0;
  if (fTag > 0.5 && fTag < 1.5) {
    vec2 p = vec2(fPhase + (lp.y > 0.0 ? 50.0 : 0.0), y);
    vec3 st = fitStone(p, dFdx(p), dFdy(p));
    float ax = abs(fPhase);
    float inside = 1.0 - smoothstep(${g(TW - 0.5)}, ${g(TW + 2.5)}, ax);
    float under = oUnder(y), over = oOver(y);
    float form = uFitK[2].w, gapK = uFitK[6].w;
    // shade under each cantilever and in the slot beside each tier
    float k = 1.0 - gapK * (0.42 * inside * exp(-under / 4.5) + 0.15 * inside * exp(-over / 1.5));
    float beside = (under > 50.0 && over > 50.0) ? exp(-max(ax - ${g(TW)}, 0.0) / 1.8) : 0.0;
    k *= 1.0 - 0.3 * gapK * beside;
    // roundness of the cores
    float turn = smoothstep(${g(TW)}, 36.0, ax);
    k *= 1.0 - form * 0.18 * turn * turn - form * 0.1 * exp(-max(y - 0.9, 0.0) / 1.2);
    diffuseColor.rgb = mix(diffuseColor.rgb, st, day);
    lmScanMask = mix(lmScanMask, uFitK[3].w, day);
    roughnessFactor = mix(roughnessFactor, 0.55, day);
    normal = normalize(mix(normal, lmN0, day));
    lmOcc = mix(lmOcc, 1.0, day); lmAO = mix(lmAO, 1.0, day);
    lmBakeSky = mix(lmBakeSky, max(lmBakeSky, uFitK[8].x), day);
    oShade = mix(oShade, 1.0, day);
    fitK = day; fitAmb = vec3(k); fitDir = vec3(mix(1.0, k, 0.5));
  }
}
`;

export const FIT_REST = /* glsl */`
if (uFitK[0].x > 0.5 && uLmNight < 1.0) {
  float day = 1.0 - uLmNight;
  vec2 lp = oLocal();
  float y = vLmWorld.y - 4.0;
  float along = dot(vLmWorld.xz, vec2(-lmWorldN.z, lmWorldN.x));
  vec2 wq = abs(lmWorldN.y) > 0.5 ? lp : vec2(along, y);
  vec2 wdx = dFdx(wq), wdy = dFdy(wq);
  if ((kind > 0.5 && kind < 1.5 && abs(lmU0.z - 0.6) < 0.01) || (kind > 6.5 && kind < 7.5)) {
    vec3 st = fitStone(wq, wdx, wdy);
    // the reveal darkens toward the glass
    if (kind > 6.5) st *= uFitK[10].w * (1.0 - 0.3 * smoothstep(10.5, 7.0, -lp.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, st, day);
    lmScanMask = mix(lmScanMask, uFitK[3].w, day);
  } else if (kind > 7.5 && kind < 8.5) {
    // deep lacquer red, measured from street photographs
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), day);
    metalnessFactor *= 1.0 - day;
    roughnessFactor = mix(roughnessFactor, 0.5, day);
    lmScanMask = mix(lmScanMask, 0.2, day);
    fitK = day; fitAmb = vec3(0.7, uFitK[10].z * 0.1, uFitK[10].z * 0.2) * uFitK[4].w; fitDir = fitAmb; fitSpec = 0.15;
    fitAdd = vec3(1.0, 0.005, 0.02) * uFitK[9].w * day * lmDisplay();
  } else if (kind > 1.5 && kind < 3.5 && lmU0.w < 50.0) {
    bool inHall = abs(lp.x) < 18.0 && lp.y > -7.0 && lp.y < 10.0;
    if (inHall && (kind < 2.5 || lp.y > -6.5)) {
      float gz = -${g(HALL.glass)};
      vec2 q0 = oCross(gz), q1 = oCross(gz + 2.0);
      vec2 e = oTo(cameraPosition.xz);
      vec2 slope = vec2(q0.x - e.x, q0.y - (cameraPosition.y - 4.0)) / max(gz - e.y, 1.0);
      vec2 huv = vec2(0.5 - (q1.x - slope.x * 0.8) / 27.0, (q1.y - slope.y * 0.8 - 0.8) / 9.6);
      huv.x = oFold(huv.x);
      vec2 t = vec2(huv.x, 1.0 - huv.y);
      vec2 dx = clamp(dFdx(t), -0.02, 0.02), dy = clamp(dFdy(t), -0.02, 0.02);
      vec3 ph = fitAt(FIT_HALL, t, dx, dy);
      vec2 rt = vec2(oFold(0.5 + slope.x * 0.35 - q0.x / 50.0), 1.0 - clamp(huv.y * 1.1 - 0.1, 0.0, 1.0));
      vec3 rf = fitAt(FIT_REFL, rt, dx, dy) * uFitK[10].y;
      // the glass mirrors more at grazing angles and above the entrance
      float graze = 1.0 - 1.0 / sqrt(1.0 + dot(slope, slope));
      float mk = clamp(uFitK[4].z * (0.7 + 1.2 * graze) * mix(0.35, 1.0, smoothstep(0.25, 0.6, huv.y)), 0.0, 0.85);
      ph = mix(vec3(dot(ph, vec3(0.2126, 0.7152, 0.0722))), ph, uFitK[7].w);
      vec3 c = (ph * (1.0 - mk) + rf * mk) * uFitK[4].x * day * lmDisplay();
      oAdd = c;
      totalEmissiveRadiance *= 1.0 - day; oKeep = 1.0 - day; oSpec = 1.0 - day;
    }
  }
}
`;

export const FIT_LIT = /* glsl */`
if (fitK > 0.0) {
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), fitAmb, fitK);
  reflectedLight.directDiffuse *= mix(vec3(1.0), fitDir, fitK);
  reflectedLight.indirectSpecular *= mix(1.0, fitSpec, fitK);
  reflectedLight.directSpecular *= mix(1.0, fitSpec, fitK);
  totalEmissiveRadiance += fitAdd;
}
`;
