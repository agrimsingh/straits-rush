// Generated photographic surfaces drawn by the fitted streetscape's own material, so they add no draw call
// and share its light.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial } from '../../../../render/lighting/shared/shader';

export const SHEET = 'roads/iterate/cross-photo.webp';
const N = 512;
export const BASE = 80;

/** Tile order in the sheet. */
export const T = {
  kerbWhite: 0, kerbBlack: 1, coated: 2, soffit: 3, roof: 4, tiles: 5, grass: 6, pavers: 7,
  mulch: 8, concrete: 9, slabs: 10, slats: 11, steel: 12, cover: 13, dark: 14, poster: 15,
} as const;
export const surf = (t: number) => BASE + t;

// metres per repeat, contrast, share of the photograph's own hue, roughness, sheen, grime at the foot
const LOOK: [number, number, number, number, number, number][] = [
  [0.9, 1.5, 0.6, 0.8, 0, 1.0],
  [0.9, 1.2, 0.5, 0.8, 0, 0.6],
  [1.4, 2.6, 0.3, 0.45, 0.7, 1.0],
  [2.2, 1.8, 0.4, 0.6, 0.15, 0],
  [2.0, 1.3, 0.7, 0.6, 0.3, 0],
  [1.2, 1.3, 0.8, 0.6, 0, 0],
  [2.6, 1.2, 1.0, 0.95, 0, 0],
  [1.4, 1.4, 0.6, 0.85, 0, 0],
  [1.6, 1.0, 1.0, 0.95, 0, 0],
  [1.6, 2.0, 0.4, 0.9, 0, 0.8],
  [1.8, 1.4, 0.5, 0.7, 0, 0],
  [1.2, 1.2, 0.8, 0.6, 0.1, 0],
  [1.0, 1.2, 0.3, 0.35, 1.2, 0.5],
  [1.8, 1.1, 1.0, 0.9, 0, 0],
  [1.5, 1.6, 0.5, 0.5, 0.5, 0.6],
  [1.0, 1.0, 1.0, 0.4, 0, 0],
];

export interface Sheet { tex: THREE.DataArrayTexture; a: THREE.Vector4[]; b: THREE.Vector4[] }

export async function loadSheet(): Promise<Sheet> {
  const bytes = await assetIO.read(SHEET);
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
  const cv = document.createElement('canvas'); cv.width = cv.height = N * 4;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(bmp, 0, 0, N * 4, N * 4); bmp.close();
  const data = new Uint8Array(N * N * 4 * 16), a: THREE.Vector4[] = [], b: THREE.Vector4[] = [];
  const lut = Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  for (let i = 0; i < 16; i++) {
    const px = c.getImageData((i % 4) * N, (i >> 2) * N, N, N).data;
    data.set(px, i * N * N * 4);
    let r = 0, g = 0, bl = 0, n = 0;
    for (let k = 0; k < px.length; k += 28) { r += lut[px[k]]; g += lut[px[k + 1]]; bl += lut[px[k + 2]]; n++; }
    const [m, con, hue, rough, sheen, grime] = LOOK[i];
    a.push(new THREE.Vector4(r / n, g / n, bl / n, 1 / m));
    b.push(new THREE.Vector4(con, hue, rough, Math.round(sheen * 10) + grime * 0.5));
  }
  const tex = new THREE.DataArrayTexture(data, N, N, 16);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return { tex, a, b };
}

const DECL = /* glsl */ `
uniform highp sampler2DArray cpTex; uniform vec4 cpA[16]; uniform vec4 cpB[16]; uniform vec4 cpTune;
float cpDet = 1.0, cpSheen = 0.0, cpOn = 0.0;
`;

// par: height in metres above the foot of the object, for grime.
const SURF = /* glsl */ `
  if (id >= ${BASE} && id < ${BASE + 16}) {
    int ci = id - ${BASE}; vec4 A = cpA[ci], B = cpB[ci];
    vec3 tx = textureGrad(cpTex, vec3(uv * A.w, float(ci)), dx * A.w, dy * A.w).rgb;
    float ml = max(dLum(A.rgb), 0.004), dl = dLum(tx) / ml;
    vec3 rel = mix(vec3(dl), tx / max(A.rgb, vec3(0.004)), B.y);
    rel = clamp(1.0 + (rel - 1.0) * B.x * cpTune.x, 0.25, 2.2);
    float sheen = floor(B.w) * 0.1, grime = fract(B.w) * 2.0;
    // Slow drift of tone across the street, and dirt splashed up from the ground.
    vec4 big = textureGrad(dNoise, wq / 11.0, wdx / 11.0, wdy / 11.0);
    rel *= 0.86 + 0.28 * big.g;
    if (grime > 0.0) {
      float streak = textureGrad(dNoise, vec2(wq.x / 2.3, wq.y / 9.0), vec2(wdx.x / 2.3, wdx.y / 9.0), vec2(wdy.x / 2.3, wdy.y / 9.0)).r;
      float reach = ci < 2 ? 0.16 : 0.9;
      float dirt = grime * (1.0 - smoothstep(0.0, reach * (0.6 + 0.8 * wn.g), par));
      rel *= mix(vec3(1.0), vec3(0.55, 0.52, 0.48), dirt * 0.8);
      if (ci >= 2) rel *= mix(1.0, 0.72 + 0.4 * streak, 0.8);
    }
    alb = min(alb * rel, vec3(0.95));
    rough = B.z; cpOn = 1.0;
    cpDet = clamp(dLum(rel), 0.3, 2.0);
    cpSheen = sheen * (0.5 + 0.6 * cpDet);
    dAO *= mix(1.0, clamp(0.55 + 0.5 * dl, 0.5, 1.0), 0.6);
  }
`;

const MARK = 'if (id != 44 && id != 54 && id != 45 && id != 46) {';
const END = '  outgoingLight = mix(outgoingLight, dNew, dW);';
const LIGHT = /* glsl */ `
  if (cpOn > 0.5) {
    // The stage flattens albedo contrast on walls; give the photograph its contrast back.
    dNew *= mix(pow(cpDet, 0.4 * cpTune.y), 1.0, dGnd);
    if (cpSheen > 0.0) {
      vec3 cR = reflect(-dView, dN);
      float fr = pow(1.0 - saturate(dot(dView, dN)), 3.0);
      float env = mix(0.25, 1.0, smoothstep(-0.25, 0.35, cR.y)) * (0.75 + 0.5 * dot(cR.xz, dSun));
      vec3 tint = mix(vec3(1.0), dAlb / max(dA, 0.02), 0.5) * (0.25 + dA);
      dNew += (dS * env * (0.10 + 0.35 * fr) * tint * dOcc + clamp(vDLight.rgb, 0.0, 4.0) * 0.05 * (0.5 + fr)) * cpSheen * cpTune.z * SRD0.z;
    }
  }
`;

/** x: texture contrast, y: contrast restored at dusk, z: sheen of metal. */
export const tune = { value: new THREE.Vector4(1, 1, 1, 0) };

export function photoSurfaces<M extends THREE.Material>(m: M, s: Sheet): M {
  m.userData.cp = tune.value;
  return extendMaterial(m, {
    id: 'roads-cross-photo', order: 1600, uniforms: { cpTex: { value: s.tex }, cpA: { value: s.a }, cpB: { value: s.b }, cpTune: tune },
    apply(sh) {
      let f = sh.fragmentShader;
      if (!f.includes(MARK)) return;
      f = f.replace('float dH(vec2 p)', () => DECL + 'float dH(vec2 p)').replace(MARK, () => SURF + MARK);
      if (f.includes('vec3 dGraze')) f = f.replace(END, () => LIGHT + END);
      sh.fragmentShader = f;
    },
  });
}
