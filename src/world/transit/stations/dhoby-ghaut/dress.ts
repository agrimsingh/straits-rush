import * as THREE from 'three';
import type { Dressing } from '../../runtime/dress';
import { canvasTexture } from '../../runtime/texture';
import { paintArt } from './art';
import { TX_CCL, TX_NEL, TX_NSL } from './site';

const edge = (tx: number) => (tx - 1.82).toFixed(3);

const head = /* glsl */ `
uniform sampler2D dgArt;
float dgLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.5 / max(fw, 1e-4), 0.0, 1.0); }
float dgIn(float d, float fw) { return 1.0 - smoothstep(-fw, fw, d); }
// distance to the nearest joint of a grid
float dgGrid(vec2 p, vec2 s) { vec2 q = (0.5 - abs(fract(p / s) - 0.5)) * s; return min(q.x, q.y); }
float dgDoor(float z) { return mod(z, 5.7) - 2.85; }
vec3 dgLin(vec3 c) { return pow(c, vec3(2.2)); }
float dgN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tH(i), tH(i + vec2(1, 0)), f.x), mix(tH(i + vec2(0, 1)), tH(i + vec2(1, 1)), f.x), f.y); }
// height above the nearest floor level
float dgUp(float y) { return y < -22.3 ? y + 28.0 : y < -15.3 ? y + 22.0 : y < -9.3 ? y + 15.0 : y + 9.0; }
// bevelled arris either side of a joint
vec2 dgBevel(vec2 p, vec2 s, float fw) { vec2 q = fract(p / s) * s, e = min(q, s - q); return sign(q - s * 0.5) * (1.0 - smoothstep(0.0, 0.012 + fw, e)) * clamp(0.02 / fw, 0.0, 1.0) * 0.5; }
`;

const patterns = /* glsl */ `
// satin steel and softened gloss on the fittings built into this station
if (pat == 5 || pat == 0) {
  vec2 q = abs(vTNrm.y) > 0.7 ? vTPos.xz : vec2(vTPos.x + vTPos.z, vTPos.y);
  float n = dgN(q * 3.0) * 0.6 + dgN(q * 17.0) * 0.4;
  tR = clamp(max(tR, tM > 0.5 ? 0.3 : 0.28) + (n - 0.5) * 0.16, 0.2, 1.0);
  tAlb *= 0.95 + 0.1 * n;
}
if (pat == 17 && tE > 2.0) { float h = tH(floor(vTPos.xz / vec2(2.4, 2.4))); tE *= 0.82 + 0.3 * h; tAlb *= mix(vec3(1.0, 0.97, 0.92), vec3(0.95, 0.98, 1.0), tH(floor(vTPos.xz / 2.4) + 4.0)); }
if (pat >= 64 && pat < 82) {
  vec2 p = vTUv; float fw = max(length(tdx) + length(tdy), 0.0015) * 0.7;
  vec4 G1 = textureGrad(uAlb, vec3(p / 1.2, 2.0), tdx / 1.2, tdy / 1.2);
  vec4 G2 = textureGrad(uAlb, vec3(p / 2.4, 1.0), tdx / 2.4, tdy / 2.4);
  vec4 N1 = textureGrad(uNrm, vec3(p / 4.0, 0.0), tdx / 4.0, tdy / 4.0);
  float spk = G1.r / 0.6, ter = G2.r / 0.6;
  vec2 wq = abs(vTNrm.y) > 0.7 ? vTPos.xz : vec2(vTPos.x + vTPos.z, vTPos.y);
  float macro = dgN(wq * 0.35) * 0.55 + dgN(wq * 1.3 + 7.0) * 0.3 + dgN(wq * 5.0 + 3.0) * 0.15;
  // faint scuffing along the lines people walk
  float walk = smoothstep(0.35, 0.8, dgN(vec2(vTPos.x * 0.6, vTPos.z * 0.08))) * 0.6 + smoothstep(0.4, 0.8, dgN(vec2(vTPos.x * 0.08, vTPos.z * 0.6) + 9.0)) * 0.4;
  float scuff = smoothstep(0.72, 0.95, dgN(vec2(vTPos.x * 9.0 + vTPos.z * 2.0, vTPos.z * 1.5))) * (1.0 - smoothstep(0.01, 0.04, fw));
  if (pat == 64) { // NSL platform: beige terrazzo, brown spine, dark band, diamonds at each door
    float ax = abs(vTPos.x), e = ${edge(TX_NSL)} - ax, dz = dgDoor(vTPos.z);
    vec3 c = tAlb;
    c = mix(c, dgLin(vec3(0.56, 0.40, 0.34)), dgIn(ax - 1.5, fw));
    c = mix(c, dgLin(vec3(0.22, 0.24, 0.26)), dgIn(abs(ax - 1.8) - 0.3, fw));
    float dm = abs(e - 2.9) + abs(dz);
    float on = step(abs(vTPos.z), 70.0);
    c = mix(c, dgLin(vec3(0.55, 0.38, 0.32)), dgIn(dm - 1.5, fw) * on);
    c = mix(c, dgLin(vec3(0.2, 0.22, 0.24)), dgIn(dm - 0.75, fw) * on);
    float j = dgLine(dgGrid(p, vec2(1.2)), 0.004, fw);
    float h = tH(floor(p / 1.2));
    tAlb = c * mix(1.0, ter, 0.8) * (0.95 + 0.1 * h) * (0.92 + 0.16 * macro) * (1.0 - 0.05 * walk - 0.06 * scuff) * (1.0 - 0.25 * j);
    tR += (G2.g - 0.5) * 0.3 + (macro - 0.5) * 0.2 + (h - 0.5) * 0.06 + walk * 0.08 + scuff * 0.1; tBump = dgBevel(p, vec2(1.2), fw) + (vec2(h, tH(floor(p / 1.2) + 3.0)) - 0.5) * 0.03;
  } else if (pat == 65) { // NSL concourse: grey granite with a rose band and inset diamonds
    vec2 id = floor(p / 0.8); float h = tH(id); spk = textureGrad(uAlb, vec3(p / 1.2 + h * 7.0, 2.0), tdx / 1.2, tdy / 1.2).r / 0.6;
    vec3 c = tAlb * (0.93 + 0.12 * h);
    float band = dgIn(abs(vTPos.x + 7.6) - 1.7, fw) * step(abs(vTPos.z), 60.0) * step(-60.0, vTPos.z);
    c = mix(c, dgLin(vec3(0.55, 0.36, 0.32)), band);
    vec2 q = vec2(vTPos.x - 7.8, mod(vTPos.z, 12.0) - 6.0); float dm = abs(q.x) + abs(q.y);
    c = mix(c, dgLin(vec3(0.5, 0.33, 0.3)), dgIn(dm - 1.3, fw) * step(vTPos.x, 11.0));
    float j = dgLine(dgGrid(p, vec2(0.8)), 0.003, fw);
    tAlb = c * spk * (0.93 + 0.14 * macro) * (1.0 - 0.05 * walk - 0.06 * scuff) * (1.0 - 0.22 * j); tR += (h - 0.5) * 0.07 + (macro - 0.5) * 0.2 + walk * 0.08 + scuff * 0.1; tBump = dgBevel(p, vec2(0.8), fw) + (vec2(h, tH(id + 3.0)) - 0.5) * 0.035;
  } else if (pat == 66 || pat == 67 || pat == 68 || pat == 76) { // polished grey granite
    vec2 s = vec2(0.9, 0.9); vec2 id = floor(p / s); float h = tH(id); spk = textureGrad(uAlb, vec3(p / 1.2 + h * 7.0, 2.0), tdx / 1.2, tdy / 1.2).r / 0.6;
    vec3 c = tAlb * (0.94 + 0.1 * h);
    float ax = abs(vTPos.x), dz = dgDoor(vTPos.z);
    if (pat == 67) {
      float e = ${edge(TX_NEL)} - ax;
      c = mix(c, dgLin(vec3(0.24, 0.25, 0.27)), dgIn(max(abs(e - 2.9) - 0.7, abs(dz) - 0.9), fw) * step(abs(vTPos.z), 70.0));
      c = mix(c, dgLin(vec3(0.45, 0.46, 0.47)), dgIn(abs(ax - 2.4) - 0.15, fw));
    } else if (pat == 68) {
      float e = ${edge(TX_CCL)} - ax;
      c = mix(c, dgLin(vec3(0.2, 0.21, 0.22)), dgIn(max(abs(e - 3.0) - 0.45, abs(mod(vTPos.z, 2.85) - 1.4) - 0.1), fw));
    } else if (pat == 76) {
      float k = mod(vTPos.z, 9.0) - 4.5;
      c = mix(c, dgLin(vec3(0.2, 0.21, 0.22)), dgIn(max(abs(k) - 0.12, abs(mod(vTPos.x, 6.0) - 3.0) - 1.6), fw));
    } else {
      c = mix(c, c * 0.62, dgLine(dgGrid(p, vec2(10.8)), 0.1, fw));
    }
    float j = dgLine(dgGrid(p, s), 0.003, fw);
    tAlb = c * mix(1.0, spk, 1.2) * (0.93 + 0.14 * macro) * (1.0 - 0.05 * walk - 0.06 * scuff) * (1.0 - 0.22 * j); tR += (h - 0.5) * 0.07 + (macro - 0.5) * 0.2 + walk * 0.08 + scuff * 0.1; tBump = dgBevel(p, s, fw) + (vec2(h, tH(id + 3.0)) - 0.5) * 0.035;
  } else if (pat == 69) { // enamelled cladding panels
    vec2 s = vec2(1.2, 1.0); vec2 id = floor(p / s); float h = tH(id);
    float j = dgLine(dgGrid(p, s), 0.007, fw);
    float low = abs(vTNrm.y) < 0.5 && vTPos.y < -1.0 ? exp(-max(dgUp(vTPos.y), 0.0) * 2.2) : 0.0;
    float streak = dgN(vec2(p.x * 6.0, p.y * 0.7));
    tAlb *= (0.94 + 0.1 * h) * (0.95 + 0.1 * macro) * (1.0 - 0.14 * low * (0.6 + 0.8 * streak)) * (1.0 - 0.6 * j);
    tAlb *= mix(vec3(1.01, 1.0, 0.985), vec3(0.99, 1.0, 1.01), tH(id + 11.0));
    tCav = 1.0 - 0.5 * j; tR += (h - 0.5) * 0.12 + (macro - 0.5) * 0.15 + low * 0.1 + j * 0.3;
    tBump = dgBevel(p, s, fw) + (vec2(h, tH(id + 5.0)) - 0.5) * 0.08;
  } else if (pat == 70) {
    tAlb *= textureGrad(dgArt, p, tdx, tdy).rgb * (0.95 + 0.1 * macro); tR += (macro - 0.5) * 0.15;
  } else if (pat == 71) { // mosaic: tesserae over the painted design
    vec2 m = abs(vTNrm.y) > 0.7 ? vTPos.xz : vec2(vTPos.x + vTPos.z, vTPos.y);
    vec3 a = textureGrad(dgArt, p, tdx, tdy).rgb;
    vec2 cell = floor(m * 40.0); float h = tH(cell);
    float mf = fw * 24.0, near = 1.0 - smoothstep(0.006, 0.02, mf);
    float j = dgLine(dgGrid(m, vec2(0.025)), 0.0015, mf) * near;
    tAlb *= a * mix(1.0, 0.85 + 0.3 * h, near) * (0.94 + 0.12 * macro) * (1.0 - 0.35 * j); tR += (macro - 0.5) * 0.15;
    tR += (h - 0.5) * 0.15 * near + j * 0.4; tBump = (vec2(h, tH(cell + 9.0)) - 0.5) * 0.12 * near;
  } else if (pat == 72) { // polished dark granite slabs
    vec2 s = vec2(1.0, 0.75); float h = tH(floor(p / s));
    float j = dgLine(dgGrid(p, s), 0.004, fw);
    tAlb *= (0.7 + 0.6 * (spk - 0.5)) * (0.9 + 0.2 * h) * (0.9 + 0.2 * macro) * (1.0 - 0.5 * j); tCav = 1.0 - 0.4 * j; tR += (h - 0.5) * 0.08 + (macro - 0.5) * 0.16; tBump = dgBevel(p, s, fw);
  } else if (pat == 73) { // perforated metal ceiling
    vec2 s = vec2(1.2, 1.2); float h = tH(floor(p / s));
    float j = dgLine(dgGrid(p, s), 0.006, fw);
    vec2 q = fract(p * 30.0) - 0.5; float near = 1.0 - smoothstep(0.006, 0.02, fw);
    float hole = mix(0.25, 1.0 - smoothstep(0.2, 0.3, length(q)), near);
    tR += (h - 0.5) * 0.12 + (macro - 0.5) * 0.12;
    tAlb *= (0.93 + 0.12 * h) * (0.95 + 0.1 * macro) * (1.0 - 0.45 * hole) * (1.0 - 0.6 * j); tCav = 1.0 - 0.5 * j - 0.3 * hole;
    tBump = (vec2(h, tH(floor(p / s) + 2.0)) - 0.5) * 0.08;
  } else if (pat == 74 || pat == 75) { // moving walkway
    float v = p.y + (pat == 74 ? -uTime : uTime);
    float g = abs(fract(p.x * 40.0) - 0.5), k = abs(fract(v / 0.4) - 0.5);
    float near = 1.0 - smoothstep(0.005, 0.02, fw);
    tAlb *= mix(0.85, 0.6 + 0.5 * step(0.25, g), near) * (1.0 - 0.6 * smoothstep(0.47, 0.5, k));
  } else if (pat == 77) { // gypsum relief
    vec4 N = textureGrad(uNrm, vec3(p * 0.8, 6.0), tdx * 0.8, tdy * 0.8);
    tAlb *= 0.92 + 0.12 * N.w; tBump = (N.xy - 0.5) * 0.8;
  } else if (pat == 78) { // forecourt paving
    vec2 s = vec2(0.6, 0.6); vec2 id = floor(p / s); float h = tH(id);
    vec2 q = mod(p, 7.2) - 3.6; float dm = abs(q.x) + abs(q.y);
    vec3 c = mix(tAlb, dgLin(vec3(0.55, 0.36, 0.32)), dgIn(dm - 1.6, fw));
    c = mix(c, dgLin(vec3(0.3, 0.3, 0.3)), dgIn(dm - 0.6, fw));
    float j = dgLine(dgGrid(p, s), 0.006, fw);
    tAlb = c * spk * (0.9 + 0.18 * h) * (0.88 + 0.24 * macro) * (1.0 - 0.4 * j); tCav = 1.0 - 0.4 * j; tR += (macro - 0.5) * 0.2; tBump = dgBevel(p, s, fw);
  } else if (pat == 80) { // painted plaster and aluminium sheet
    vec4 N = textureGrad(uNrm, vec3(wq * 0.7, 6.0), tdx * 0.7, tdy * 0.7);
    tAlb *= (0.93 + 0.14 * macro) * (0.96 + 0.08 * dgN(vec2(wq.x * 4.0, wq.y * 0.5))); tR += (macro - 0.5) * 0.18; tBump = (N.xy - 0.5) * 0.25;
  }
}
`;

const artU: THREE.IUniform<THREE.Texture | null> = { value: null };
let users = 0;

export const dressing: Dressing = {
  id: 'dhoby-ghaut', head, patterns, uniforms: { dgArt: artU },
  attach() {
    if (!artU.value) artU.value = canvasTexture(paintArt());
    users++;
    return { dispose() { if (--users === 0 && artU.value) { artU.value.dispose(); artU.value = null; } } };
  },
};
export const exteriorDressing: Dressing = { id: 'dhoby-ghaut-ext', head, patterns, uniforms: { dgArt: artU } };
