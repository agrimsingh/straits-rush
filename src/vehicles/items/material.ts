/**
 * One uber material for every item. Per-vertex PBR and procedural surface patterns, per-instance
 * animation. Everything is drawn instanced so all items share a single program.
 */
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { EnvState, MaterialService } from '../../core/world-types';
import { pbrGlsl } from '../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../render/materials/pbr/store';
import { adoptMaterial, injectChunk, liveEnv, mergeShaders, patchMaterial } from '../core/renderBridge';
import { ALIASES, either, PICK } from './shared';

let detail: THREE.DataTexture | null = null;

/** Tileable 256² detail: R fbm, G crinkle ridges, B speckle, A cells. */
function detailTex() {
  if (detail) return detail;
  const N = 256, rng = new Rng(91);
  const lat = (n: number) => Float32Array.from({ length: n * n }, () => rng.next());
  const oct = [4, 8, 16, 32, 64].map((n) => ({ n, g: lat(n) }));
  const oct2 = [6, 12, 24].map((n) => ({ n, g: lat(n) }));
  const samp = (o: { n: number; g: Float32Array }, x: number, y: number) => {
    const fx = x * o.n, fy = y * o.n, xi = Math.floor(fx), yi = Math.floor(fy);
    let u = fx - xi, v = fy - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const x0 = ((xi % o.n) + o.n) % o.n, y0 = ((yi % o.n) + o.n) % o.n, x1 = (x0 + 1) % o.n, y1 = (y0 + 1) % o.n;
    const a = o.g[y0 * o.n + x0], b = o.g[y0 * o.n + x1], c = o.g[y1 * o.n + x0], d = o.g[y1 * o.n + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const C = 10, cells = Float32Array.from({ length: C * C * 2 }, () => rng.next());
  const d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N;
    let f = 0, amp = 0.5, tot = 0;
    for (const o of oct) { f += samp(o, x, y) * amp; tot += amp; amp *= 0.55; }
    f = Math.min(1, Math.max(0, (f / tot - 0.5) * 1.9 + 0.5));
    // Worley-based creases for crumpled film.
    const cx = x * C + (f - 0.5) * 0.8, cy = y * C + (f - 0.5) * 0.8;
    let d1 = 9, d2 = 9;
    const ci = Math.floor(cx), cj = Math.floor(cy);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const gi = ci + a, gj = cj + b, k = ((((gj % C) + C) % C) * C + (((gi % C) + C) % C)) * 2;
      const dd = Math.hypot(gi + cells[k] - cx, gj + cells[k + 1] - cy);
      if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
    }
    let r = 0; amp = 0.6; tot = 0;
    for (const o of oct2) { r += (1 - Math.abs(samp(o, x + (f - 0.5) * 0.15, y) * 2 - 1)) * amp; tot += amp; amp *= 0.5; }
    r = r / tot;
    const crease = Math.min(1, (d2 - d1) * 2.2);
    const k4 = (j * N + i) * 4;
    d[k4] = f * 255;
    d[k4 + 1] = Math.min(255, (crease * 0.55 + r * r * 0.45) * 255);
    d[k4 + 2] = (0.5 * rng.next() + 0.5 * samp(oct[4], x, y)) * 255;
    d[k4 + 3] = Math.min(1, d1) * 255;
  }
  detail = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.magFilter = THREE.LinearFilter; detail.minFilter = THREE.LinearMipmapLinearFilter; detail.generateMipmaps = true;
  detail.anisotropy = 4; detail.needsUpdate = true; detail.userData.shared = true;
  return detail;
}

export const itemUniforms = {
  iTime: { value: 0 },
  /** x: emissive gain, y: rim gain, w: night. */
  iLook: { value: new THREE.Vector4(1, 1, 0, 0) },
  iDetail: { value: null as THREE.Texture | null },
};

/** Keep emission and rim in step with exposure. */
/** Set by the race system while the shared render kernel drives exposure. */
export const itemLook = { kernel: false };
export function syncItemLook(t: number, env?: EnvState) {
  itemUniforms.iTime.value = t;
  const le = itemLook.kernel ? liveEnv() : null, live = !!le;
  const night = live ? le!.night ?? 0 : env?.night ?? 0;
  const exp = live ? Math.max(1, le!.baseExposure ?? 1) : 1;
  itemUniforms.iLook.value.set(1 / Math.pow(exp, 0.8), (1 + night * 0.6) / exp, 0, night);
}

const VPARS = /* glsl */`
attribute vec4 iCol; attribute vec4 iPbr; attribute vec4 iPat; attribute vec4 iRig; attribute vec3 iPiv;
attribute vec4 iA; attribute vec4 iB; attribute vec4 iTintA; attribute vec4 iTintB;
uniform float iTime;
varying vec4 vIC; varying vec4 vIP; varying vec4 vIU; varying vec3 vIL; varying vec3 vIV;
`;
const VHEAD = /* glsl */`
attribute vec4 iRig; attribute vec3 iPiv; attribute vec4 iA; attribute vec4 iB;
uniform float iTime;
`;
const VFN = /* glsl */`
mat3 iRot(int ax, float a) {
  float c = cos(a), s = sin(a);
  if (ax == 0) return mat3(1, 0, 0, 0, c, s, 0, -s, c);
  if (ax == 1) return mat3(c, 0, -s, 0, 1, 0, s, 0, c);
  return mat3(c, s, 0, -s, c, 0, 0, 0, 1);
}
mat3 iAxis(vec3 k, float a) {
  float c = cos(a), s = sin(a), t = 1.0 - c;
  return mat3(t*k.x*k.x+c, t*k.x*k.y+s*k.z, t*k.x*k.z-s*k.y, t*k.x*k.y-s*k.z, t*k.y*k.y+c, t*k.y*k.z+s*k.x, t*k.x*k.z+s*k.y, t*k.y*k.z-s*k.x, t*k.z*k.z+c);
}
float iEase(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
// Both wings of a kite swing shut on the spine like a closing book.
void iFold(inout vec3 p, inout vec3 n, vec3 o, float w) {
  float f = iA.y; vec3 q = p - o; q.z += w * (1.0 - f); q.z *= 1.0 - 0.8 * f;
  mat3 R = iRot(1, (q.x < 0.0 ? 1.0 : -1.0) * 1.48 * f);
  p = o + R * q; n = R * n;
}
// iA: open, breakup, motion, seed.  iB: glow, off, chase, extra (bend / rope length).
void iDeform(inout vec3 p, inout vec3 n) {
  int op = int(iRig.x + 0.5);
  if (op == 0) return;
  float a = iRig.y, b = iRig.z, c = iRig.w, t = iTime + iA.w * 7.31;
  if (op == 1) {
    p = iRot(0, a * iA.x) * p; n = iRot(0, a * iA.x) * n; p += iPiv * iA.x;
  } else if (op == 2) {
    float k = iEase((iA.x - c) / max(0.01, 1.0 - c));
    mat3 R = iRot(int(b + 0.5), a * k);
    p = R * (p - iPiv) + iPiv; n = R * n;
  } else if (op == 3) {
    float ph = t * 17.0 + b + p.x * 9.0 + p.y * 7.0;
    float w = (sin(ph) + 0.5 * sin(ph * 1.73 + 1.0)) * a * (0.25 + iA.z);
    n = normalize(n + vec3(cos(ph) * a * 8.0 * iA.z, 0.0, 0.0));
    if (c > 0.5) iFold(p, n, iPiv, w);
    else p.z += w + iA.y * abs(p.x) * 1.2;
  } else if (op == 4) {
    float ph = t * (8.0 + 8.0 * iA.z) - a * 9.0 + b;
    if (b > 5.0 && iA.y > 0.0) {
      vec3 r = iPiv, rn = vec3(0, 0, 1); iFold(r, rn, vec3(0.0), 0.0);
      p += r - iPiv;
    }
    float amp = c * a * a * 1.5 * (0.35 + 0.65 * iA.z);
    p.x += sin(ph) * amp + iB.w * a * a * 0.8;
    p.y += sin(ph * 0.7 + 2.0) * amp * 0.6;
    p.z += cos(ph) * amp * 0.5;
    n = normalize(n + vec3(cos(ph) * 0.8 * a, 0.0, 0.0));
  } else if (op == 5) {
    mat3 R = iRot(2, t * a); p = R * (p - iPiv) + iPiv; n = R * n;
  } else if (op == 6) {
    vec3 k = normalize(vec3(cos(a), 0.0, sin(a)));
    mat3 R = iAxis(k, iA.y * c);
    p = R * (p - iPiv) + iPiv; n = R * n;
  } else if (op == 7) {
    float k = iEase(iA.x * 1.8 - a * 0.8);
    mat3 R = iRot(1, (1.0 - k) * 1.6);
    p = mix(vec3(p.x * 0.4, 0.5, -0.8), p, k);
    p = R * p; n = R * n;
    float g = c * smoothstep(-1.2, 2.6, p.z) * 2.5 * (0.4 + iA.z);
    p.y += sin(t * 7.0 + b - p.z * 2.2) * g;
    p.x += cos(t * 5.0 + b - p.z * 1.7) * g * 0.8;
  } else if (op == 8) {
    float env = sin(a * 3.14159);
    p.y += env * (-iA.x * 0.5 + sin(t * 70.0 + a * 18.0) * 0.006 * iA.z * c);
    p.x += env * sin(t * 53.0 + a * 9.0) * 0.005 * iA.z;
  } else if (op == 9) {
    // Telescoping slide along X.
    p.x += a * iEase((iA.x - c) / 0.6);
  } else if (op == 10) {
    mat3 R = iRot(2, a * iEase((iA.x - 0.55) / 0.45));
    p = R * (p - iPiv) + iPiv; n = R * n;
    p.x += b * iEase((iA.x - c) / 0.6);
  }
}
`;


const VOUT = /* glsl */`
{
  vec3 col = iCol.rgb * iCol.rgb;
  if (iPat.z > 0.5) col *= iPat.z > 1.5 ? iTintB.rgb : iTintA.rgb;
  vIC = vec4(col, iCol.a);
  float em = iPbr.z * iB.x;
  float seq = iPat.y;
  if (seq >= 0.0) {
    if (iB.y > 0.0 && fract(seq * 7.13 + 0.37) < iB.y) em = 0.0;
    if (iPat.x > 15.5 && iPat.x < 16.5) {
      float ch = 0.5 + 0.5 * sin(seq * 18.85 - iB.z * 6.2832);
      em *= mix(0.7, 1.3, ch);
      vIC.rgb *= mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.85, 0.6), ch);
    }
  }
  vIP = vec4(iPbr.xy, em, iPbr.w);
  vIU = vec4(uv, iPat.x, iPat.w);
  if (int(iRig.x + 0.5) == 8) vIU.x = iRig.y * iB.w / 0.19;
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  vIL = normal;
  vIV = transpose(mat3(M)) * (cameraPosition - (M * vec4(transformed, 1.0)).xyz) / max(1e-6, dot(M[0].xyz, M[0].xyz));
  vIT = iA;
  vIG = iB;
  // Without a sequence, iB.y is the drop from the centre to the road.
  vIH = seq < 0.0 && iB.y > 0.0 ? (M * vec4(transformed, 0.0)).y + iB.y : 9.0;
}
`;

const FPARS = /* glsl */`
varying vec4 vIC; varying vec4 vIP; varying vec4 vIU; varying vec3 vIL; varying vec3 vIV; varying vec4 vIT; varying vec4 vIG;
varying float vIH;
uniform sampler2D iDetail; uniform vec4 iLook; uniform float iTime;
float iH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float iAA(float d) { float w = max(fwidth(d), 1e-4); return smoothstep(-w, w, d); }
vec3 iBump(vec3 N, vec3 P, float h) {
  vec3 dx = dFdx(P), dy = dFdy(P);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * N - g);
}
// Sparse droplets on a cell grid; returns slope xy and mask z.
vec3 iDrops(vec2 q, float amt) {
  vec2 id = floor(q); float h = iH(id);
  vec2 f = fract(q) - 0.5 - (vec2(fract(h * 17.0), fract(h * 31.0)) - 0.5) * 0.4;
  float r = 0.1 + 0.18 * fract(h * 7.3); f /= r;
  float on = step(1.0 - amt, fract(h * 3.1)) * smoothstep(1.0, 0.75, length(f));
  return vec3(f * on, on);
}
vec2 iH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float iDrip(float u, float n, float seed) { float x = u * n, i = mod(floor(x), n), h = iH(vec2(i, seed)); float d = abs(fract(x) - 0.5 + (fract(h * 7.0) - 0.5) * 0.3) * 2.0; h = fract(h * 3.7); return h * h * 1.3 * (1.0 - smoothstep(0.0, 1.0, d));}
vec3 iIco(int i) {
  const float a = 0.525731, b = 0.850651;
  if (i == 0) return vec3(-a, b, 0); if (i == 1) return vec3(a, b, 0);
  if (i == 2) return vec3(0, -a, b); if (i == 3) return vec3(0, a, b);
  if (i == 4) return vec3(b, 0, -a); return vec3(b, 0, a);
}
// Height of hoop i where it crosses hoop j; mirrors over() in models/sport.ts.
float iOver(vec3 a, vec3 b, vec3 p) { return sign(dot(cross(a, b), p) * dot(a, b)); }
float iBoxD(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
`;

// Evaluates the surface into locals before lighting.
const FSURF = /* glsl */`
vec3 iAlb = vIC.rgb;
float iAo = vIC.a, iR = vIP.x, iM = vIP.y, iE = vIP.z, iS = vIP.w, iHt = 0.0;
vec2 iuv = vIU.xy;
int ip = int(vIU.z + 0.5);
float iFade = 1.0 - smoothstep(0.004, 0.03, fwidth(iuv.x) + fwidth(iuv.y));
vec4 iD = texture2D(iDetail, iuv * 1.3);
vec4 iF = texture2D(iDetail, iuv * 5.1 + 0.37);
vec3 iEmC = vIC.rgb;
vec3 iGlassTint = vec3(1.0); float iGlass = 0.0, iMatte = 0.0, iBrush = 0.0, iSpec = 0.0, iEdge = 0.0; vec2 iSlope = vec2(0.0); vec3 iPert = vec3(0.0); float iThru = 0.0, iSheen = 0.0; vec2 iTilt = vec2(0.0);
vec2 iDx = dFdx(iuv), iDy = dFdy(iuv);
{
  iAlb *= 0.92 + 0.16 * iD.r;
  iR += (iD.r - 0.5) * 0.12 + (iF.b - 0.5) * 0.06;
  if (ip == 0) { iHt = iF.r * 0.0006; }
  else if (ip == 1) { // enamel
    iHt = iF.r * 0.0005 + iD.r * 0.002;
    iR += (iF.r - 0.5) * 0.08;
  } else if (ip == 2) { // a bundle of three split-rattan strips; u along in metres, v 0..1 across
    float x = clamp(iuv.y, 0.0, 0.999) * 3.0, si = floor(x), sx = fract(x) - 0.5;
    float hsh = iH(vec2(si, floor(vIC.g * 40.0)));
    float fadeS = 1.0 - smoothstep(0.2, 0.6, fwidth(x));
    bool orange = iS > 0.5 && si == 1.0;
    vec2 fq = vec2(iuv.x * 0.4 + hsh * 3.0, x * 0.35 + si);
    float fib = textureGrad(iDetail, fq, iDx * vec2(0.4, 1.0), iDy * vec2(0.4, 1.0)).r;
    float fib2 = textureGrad(iDetail, vec2(iuv.x * 1.2, x * 2.0), iDx * vec2(1.2, 6.0), iDy * vec2(1.2, 6.0)).b;
    float along = textureGrad(iDetail, vec2(iuv.x * 0.7 + hsh, si * 0.31), iDx * 0.7, iDy * 0.7).r;
    float node = (1.0 - smoothstep(0.0, 0.012, abs(fract(iuv.x * 1.7 + hsh) - 0.5))) * fadeS;
    vec3 cane = vIC.rgb * (0.86 + 0.24 * hsh) * (0.84 + 0.3 * fib) * (0.92 + 0.16 * along) * (0.94 + 0.12 * fib2);
    cane = mix(cane, cane * vec3(0.55, 0.45, 0.35), node * 0.8);
    vec3 syn = vec3(0.78, 0.17, 0.02) * (0.9 + 0.2 * along);
    iAlb = orange ? syn : cane;
    float gapd = smoothstep(0.5, 0.34, abs(sx));
    iAlb *= mix(0.86, 0.45 + 0.55 * gapd, fadeS);
    iTilt = vec2(0.0, sx * 1.1 * fadeS + (fib - 0.5) * 0.2);
    iAo *= mix(1.0, 0.7 + 0.3 * gapd, fadeS);
    iR = (orange ? 0.38 : 0.42 + (fib - 0.5) * 0.25) + (1.0 - gapd) * 0.2;
    // The far side seen through the holes lies in the ball's own shade.
    if (!gl_FrontFacing) { iAlb *= 0.45; iAo *= 0.45; iR = 0.8; }
    iS = 0.0;
  } else if (ip == 3) { // woven cloth
    vec2 g = iuv * 260.0; float wv = sin(g.x) * sin(g.y);
    float cr = 1.0 - abs(texture2D(iDetail, iuv * vec2(1.2, 3.0)).r * 2.0 - 1.0);
    iAlb *= 1.0 + wv * 0.1 * iFade + (iF.b - 0.5) * 0.1;
    iHt = iD.r * 0.005 + cr * cr * 0.003 + wv * 0.0002 * iFade;
    iThru = iS * 0.6; iSheen = 0.08; iR = 0.9;
  } else if (ip == 4) { // iced coffee in a plastic bag; uv = turn 0..1, 0 at base .. 1 at surface
    float v = iuv.y;
    vec2 mtr = vec2(iuv.x * 1.3, v * 0.4);
    float sw = texture2D(iDetail, vec2(iuv.x, v * 0.6)).r;
    float sw2 = texture2D(iDetail, vec2(iuv.x * 2.0 + sw * 0.2, v * 0.35 + 0.4)).r;
    vec3 dark = vIC.rgb * vec3(0.5, 0.36, 0.28), milk = vIC.rgb * vec3(1.3, 1.35, 1.35);
    float g = smoothstep(0.0, 1.05, v + (sw - 0.5) * 0.3);
    iAlb = mix(dark, mix(vIC.rgb, milk, g * 0.8), smoothstep(0.0, 0.8, g));
    iAlb = mix(iAlb, milk, smoothstep(0.5, 0.9, sw2) * 0.25 * g);
    // A few distinct cubes floating just under the surface.
    float cells = 7.0; vec2 q = vec2(iuv.x * cells + 0.75, (v - 1.0) * 2.0);
    float ci = mod(floor(q.x), cells); float h = iH(vec2(ci, 3.0));
    for (int r = 0; r < 2; r++) {
      float hh = r == 0 ? h : fract(h * 5.7 + 0.3);
      vec2 f = vec2(fract(q.x) - 0.5 + (hh - 0.5) * 0.1, q.y + (r == 0 ? 0.2 + hh * 0.1 : 0.75 + hh * 0.1));
      float an = (hh - 0.5) * 1.0; f = mat2(cos(an), sin(an), -sin(an), cos(an)) * f;
      float cd = iBoxD(f, vec2(0.2, 0.19)) - 0.05;
      float vis = r == 0 ? (mod(ci + 2.0, 3.0) < 0.5 ? 0.0 : 1.0 - smoothstep(0.35, 0.7, -q.y) * 0.6) : 0.4 * step(0.5, hh);
      float inside = smoothstep(0.04 + float(r) * 0.05, -0.04 - float(r) * 0.05, cd);
      float rim = exp(-abs(cd + 0.02) * 26.0);
      float facet = smoothstep(-0.12, 0.12, f.y - f.x * 0.5 - 0.04 + sw2 * 0.08);
      float thick = smoothstep(0.0, -0.2, cd);
      vec3 body = mix(mix(iAlb, vec3(0.62, 0.5, 0.4), 0.42), iAlb * vec3(0.6, 0.52, 0.48), facet * 0.4 + thick * 0.5);
      body *= 0.92 + 0.16 * iD.a;
      iAlb = mix(iAlb, body, inside * vis);
      rim *= 0.5 + 0.5 * smoothstep(-0.1, 0.15, f.y - f.x * 0.4);
      float gl = inside * exp(-abs(f.y - f.x * 0.8 - 0.05) * 50.0);
      iAlb = mix(iAlb, vec3(0.8, 0.68, 0.58), (rim * 0.7 + gl * 0.3) * vis * (0.6 + 0.6 * iD.r));
    }
    // Meniscus line.
    iAlb = mix(iAlb, vIC.rgb * 1.6, smoothstep(0.97, 1.0, v));
    // Crinkles: long vertical creases gathering upward.
    float wr = texture2D(iDetail, vec2(iuv.x * 3.0 + sw * 0.08, v * 0.35)).r;
    float crease = 1.0 - abs(wr * 2.0 - 1.0); crease *= crease;
    vec4 cr = texture2D(iDetail, mtr * vec2(2.5, 1.4));
    iHt = (crease * 0.004 + cr.g * 0.0012) * (0.3 + 0.9 * smoothstep(0.3, 1.0, v));
    // Condensation.
    float fade = 1.0 - smoothstep(0.08, 0.3, fwidth(iuv.x * 90.0));
    vec3 d1 = iDrops(vec2(iuv.x * 90.0, v * 28.0), 0.55), d2 = iDrops(vec2(iuv.x * 40.0 + 0.3, v * 12.5), 0.22);
    d1 *= fade; d2 *= fade;
    iSlope = d1.xy * 0.5 + d2.xy * 0.8;
    float dm = max(d1.z, d2.z);
    iAlb = mix(iAlb + 0.012, iAlb * (1.0 + 0.5 * (d1.y + d2.y)) + 0.03, dm * 0.76);
    iR = mix(0.2 + 0.06 * cr.g, 0.03, dm);
    iSpec = 1.0;
  } else if (ip == 5) { // durian husk between thorns; u 0..1 across one segment, v along
    vec2 g = mat2(0.707, 0.707, -0.707, 0.707) * vec2(iuv.x * 12.0, iuv.y * 26.0);
    vec2 c = fract(g) - 0.5; float pyr = 0.5 - max(abs(c.x), abs(c.y));
    iAlb *= (0.75 + 0.6 * pyr) * (0.85 + 0.3 * iD.r);
    iHt = pyr * 0.01 * iFade;
    float seamD = min(iuv.x, 1.0 - iuv.x);
    iAlb = mix(iAlb, vec3(0.09, 0.07, 0.025), 0.6 * (1.0 - smoothstep(0.0, 0.03, seamD)));
    iR += (iF.r - 0.5) * 0.2;
  } else if (ip == 6) { // wood / stalk
    float s = texture2D(iDetail, vec2(iuv.x * 8.0, iuv.y * 0.8)).r;
    iAlb *= 0.65 + 0.7 * s; iHt = s * 0.004;
  } else if (ip == 7) { // kite sail, uv in sail space
    vec2 p = iuv; float ax = abs(p.x);
    float d = p.y - ax * 0.85;
    float band = (min(d + 0.02, 0.17 - d));
    float band2 = min(d + 0.36, -0.22 - d);
    float dark = p.x > 0.0 ? iAA(band) : iAA(band2);
    float split = p.x > 0.0 ? iAA(min(d + 0.36, -0.30 - d)) : iAA(min(d + 0.02, 0.04 - d));
    dark = max(dark, split);
    vec3 ch = vec3(0.03, 0.03, 0.036);
    iAlb = mix(iAlb, ch * (0.85 + 0.3 * iD.r), dark);
    iS *= 1.0 - dark * 0.85;
    vec2 g = fract(iuv * 70.0) - 0.5; float rip = smoothstep(0.42, 0.5, max(abs(g.x), abs(g.y)));
    iAlb *= 1.0 - rip * 0.12 * iFade;
    float seam = smoothstep(0.006, 0.0, abs(p.x > 0.0 ? band : band2));
    // Tension creases fan out from the wingtips and the nose.
    vec2 tw = vec2(ax - 0.42, p.y - 0.14), tn = vec2(p.x, p.y - 0.5);
    float rw = length(tw), rn = length(tn);
    float cw = sin(atan(tw.y, tw.x) * 22.0 + iD.r * 5.0) * exp(-rw * 5.0);
    float cn = sin(atan(tn.x, -tn.y) * 26.0 + iD.g * 5.0) * exp(-rn * 6.0);
    float cr = 1.0 - abs(texture2D(iDetail, iuv * 1.8 + 0.2).r * 2.0 - 1.0);
    iHt = (cw + cn) * 0.0022 + cr * cr * 0.004 + iD.r * 0.004 + seam * 0.0015 + rip * 0.0002 * iFade;
    // Corner reinforcements in charcoal dacron.
    float corner = max(max(0.075 - rw, 0.08 - rn), 0.07 - length(vec2(p.x, p.y + 0.5)));
    float patchOn = iAA(corner);
    iAlb = mix(iAlb, ch * 1.3, patchOn);
    iHt += patchOn * 0.001;
    iS *= 1.0 - patchOn;
    iR = vIP.x + (iD.r - 0.5) * 0.2 + (cr - 0.5) * 0.1;
    iThru = iS; iSheen = 0.15; iR = max(iR, 0.75);
  } else if (ip == 8) { // LED matrix, uv 0..1 over a 3:1 panel
    vec2 cells = vec2(54.0, 18.0); vec2 g = iuv * cells; vec2 cid = (floor(g) + 0.5) / cells;
    vec2 p = vec2(cid.x * 3.0, cid.y);
    float ci = floor(p.x); vec2 q = vec2(fract(p.x) - 0.56, p.y - 0.5);
    float chv = step(abs(q.x + abs(q.y) * 0.9 - 0.17), 0.16) * step(abs(q.y), 0.42);
    float led = smoothstep(0.55, 0.3, length(fract(g) - 0.5));
    float far = smoothstep(0.3, 0.8, fwidth(g.x));
    led = mix(led, 0.75, far);
    float pulse = 0.7 + 0.3 * (0.5 + 0.5 * sin((iTime * (4.0 + vIT.x * 10.0)) - ci * 2.1));
    float halo = (1.0 - smoothstep(0.1, 0.45, abs((fract(iuv.x * 3.0) - 0.56) + abs(iuv.y - 0.5) * 0.9 - 0.17)));
    iE *= chv * led * pulse * 0.9 + halo * 0.06; iEmC = vec3(1.0, 0.012, 0.03);
    iAlb = vec3(0.01) + vec3(0.03, 0.0, 0.0) * led * 0.3; iR = 0.2;
  } else if (ip == 9) { // tissue film with wave band; uv centred, metres
    float wv = iuv.y - 0.22 + 0.022 * sin(iuv.x * 8.0) + 0.008 * sin(iuv.x * 15.0 + 1.0);
    float band = iAA(0.035 - abs(wv)) + iAA(0.01 - abs(wv - 0.25));
    iAlb = mix(iAlb, vec3(0.78, 0.8, 0.8), clamp(band, 0.0, 1.0));
    float slit = smoothstep(0.012, 0.006, abs(iuv.y - 0.1) + max(abs(iuv.x) - 0.17, 0.0));
    iAlb *= 1.0 - slit * 0.6;
    float w1 = 1.0 - abs(texture2D(iDetail, iuv * vec2(1.6, 2.4) + 0.4).r * 2.0 - 1.0);
    float ends = 0.5 + smoothstep(0.15, 0.35, abs(iuv.x));
    iHt = (w1 * w1 * w1 * 0.006 + iD.r * 0.004) * ends + iF.g * 0.0003;
    iR = 0.24 + 0.14 * iD.r; iSpec = 0.6;
  } else if (ip == 10) { // glass marble interior
    vec3 P = normalize(vIL); vec3 I = -normalize(vIV);
    bool hero = iE > 0.0;
    vec3 Rf = refract(I, P, hero ? 0.74 : 0.7);
    vec3 acc = vec3(0.0); float cov = 0.0;
    float VR = hero ? 0.5 : 0.62, VY = hero ? 0.6 : 0.7;
    // March only inside the bounding sphere of the vanes.
    float B = max(VR, VY) + 0.04, bb = -dot(P, Rf), disc = bb * bb - (1.0 - B * B);
    if (disc > 0.0) {
      float sq = sqrt(disc), t0 = bb - sq;
      const int MAXS = 22;
      int STEPS = hero ? MAXS : 10;
      float ds = 2.0 * sq / float(STEPS), tw = hero ? 2.4 : 2.0;
      vec3 xp = P + Rf * t0;
      vec2 q0 = xp.xz; float c0 = cos(xp.y * tw), s0 = sin(xp.y * tw);
      vec2 r0 = mat2(c0, s0, -s0, c0) * q0;
      vec3 lg = normalize(vec3(0.4, 0.8, -0.5));
      for (int k = 1; k <= MAXS; k++) {
        if (k > STEPS) break;
        vec3 x = P + Rf * (t0 + ds * float(k));
        float c1 = cos(x.y * tw), s1 = sin(x.y * tw);
        vec2 r1 = mat2(c1, s1, -s1, c1) * x.xz;
        // Two crossed sheets; test the nearer crossing first.
        bool cx = r0.x * r1.x < 0.0, cy = r0.y * r1.y < 0.0;
        float fx = cx ? r0.x / (r0.x - r1.x) : 2.0, fy = cy ? r0.y / (r0.y - r1.y) : 2.0;
        for (int j = 0; j < 2; j++) {
          bool X = (j == 0) == (fx < fy);
          float fr = X ? fx : fy;
          if (fr > 1.0) continue;
          vec3 h = mix(xp, x, fr);
          float yn = h.y / VY; float lim = pow(max(0.0, 1.0 - yn * yn), 0.85);
          float ext = VR * lim, rr = length(h.xz);
          if (ext <= 0.0 || rr >= ext) continue;
          float e = rr / ext, side = X ? mix(r0.y, r1.y, fr) : mix(r0.x, r1.x, fr);
          vec3 vn = normalize(vec3(-h.z, rr * tw, h.x) + 1e-5);
          float face = abs(dot(vn, Rf));
          float sh = 0.5 + 0.5 * abs(dot(vn, lg));
          float aa = smoothstep(1.0, 0.9, e);
          vec3 c; float op;
          if (hero) {
            vec3 turq = vec3(0.0, 0.6, 0.6), deep = vec3(0.0, 0.16, 0.26), gold = vec3(1.0, 0.6, 0.12);
            float sw = 0.5 + 0.5 * sin(h.y * 14.0 + e * 5.0);
            c = mix(turq * 1.15, turq * 0.85, e) * (0.9 + 0.2 * sw);
            // One pair of vanes carries a milky ribbon, the other a thread of gold.
            float rib = (1.0 - smoothstep(0.04, 0.12, abs(e - 0.5 + 0.06 * sin(h.y * 7.0))));
            c = mix(c, X && side > 0.0 ? gold : vec3(0.55, 0.95, 0.9), rib * 0.65);
            if (!X) c = mix(c, gold, (1.0 - smoothstep(0.03, 0.08, abs(e - 0.74))) * 0.85);
            c = mix(c, deep, smoothstep(0.72, 1.0, e) * 0.8);
            // Joined milky core.
            c = mix(c, vec3(0.1, 0.75, 0.68), smoothstep(0.09, 0.0, rr) * 0.6);
            op = mix(0.8, 0.96, smoothstep(0.5, 0.9, e)) ;
            op = mix(op, 0.97, 1.0 - face);
            op *= aa;
          } else {
            c = mix(vIC.rgb * 1.1, vec3(0.85, 0.9, 0.9), (1.0 - smoothstep(0.05, 0.1, abs(e - 0.6))) * 0.6);
            c *= 1.0 - 0.5 * smoothstep(0.75, 1.0, e);
            op = 0.9 * aa;
          }
          float gloss = pow(abs(dot(reflect(Rf, vn), lg)), 18.0);
          c = c * (0.25 + 1.05 * sh * mix(0.7, 1.0, face)) + gloss * mix(c, vec3(1.0), 0.5) * 0.7;
          c *= 1.0 - 0.4 * float(k) / float(STEPS);
          acc += c * op * (1.0 - cov); cov += op * (1.0 - cov);
        }
        if (cov > 0.98) break;
        xp = x; r0 = r1;
      }
    }
    iGlassTint = (hero ? mix(vec3(1.0), vec3(0.35, 0.95, 0.9), 0.8) * 0.85 : vIC.rgb * 0.9 + 0.12) * (1.0 - cov);
    iGlass = 1.0;
    iEmC = acc;
    iE = (hero ? 0.95 : 0.45) * vIG.x;
    iAlb = acc * (hero ? 0.2 : 0.7);
    iR = 0.03; iM = 0.0;
  } else if (ip == 11) { // brushed metal along u
    float s = texture2D(iDetail, vec2(iuv.x * 0.12, iuv.y * 16.0)).r;
    float s2 = texture2D(iDetail, vec2(iuv.x * 0.3, iuv.y * 60.0)).r;
    float s3 = texture2D(iDetail, vec2(iuv.x * 0.5, iuv.y * 30.0)).b;
    iAlb *= 0.9 + 0.12 * s + 0.08 * s2; iR = vIP.x + (s - 0.5) * 0.1 + (s2 - 0.5) * 0.14 + (s3 - 0.5) * 0.05;
    iHt = s2 * 0.0004 * iFade;
    if (iS > 0.0) { iBrush = iS * (0.6 + 0.8 * s2); iS = 0.0; }
  } else if (ip == 12) { // double braid; u along in circumferences, v around 0..1
    vec2 q = vec2(iuv.x * 5.0, iuv.y * 6.0);
    float fadeB = 1.0 - smoothstep(0.25, 0.9, max(fwidth(q.x), fwidth(q.y)) * 0.7);
    vec2 g = vec2(q.x + q.y, q.x - q.y);
    vec2 id = floor(g), fr = fract(g) - 0.5;
    bool o = mod(id.x + id.y, 2.0) < 1.0;
    float across = o ? fr.x : fr.y, along = o ? fr.y : fr.x;
    float prof = sqrt(max(0.0, 1.0 - 4.0 * across * across * 0.95));
    float dprof = 1.0 - 4.0 * along * along * 0.5;
    float yarn = sin(across * 28.0 + along * 6.0) * 0.5;
    float hh = prof * dprof;
    vec2 gr = vec2(o ? across : 0.5 * along, o ? 0.5 * along : across);
    iSlope = vec2(gr.x + gr.y, (gr.x - gr.y)) * 1.8 * fadeB;
    float tone = fract(sin(dot(mod(o ? vec2(id.x, 0.0) : vec2(7.0, id.y), 6.0), vec2(12.9, 78.2))) * 43758.5);
    iAlb *= mix(0.9, (0.6 + 0.55 * hh) * (0.9 + 0.2 * tone) * (1.0 + yarn * 0.12), fadeB);
    iAo *= mix(1.0, 0.7 + 0.3 * hh, fadeB);
    iHt = hh * 0.0015 * fadeB;
    iR = 0.7;
  } else if (ip == 13) { // shaved ice; uv = azimuth 0..1, height 0..1
    float v = iuv.y;
    vec2 q = vec2(iuv.x * 3.0, v);
    vec4 dn = texture2D(iDetail, q);
    float wob = texture2D(iDetail, vec2(iuv.x, v * 0.5)).r - 0.5;
    float strk = texture2D(iDetail, vec2(iuv.x * 6.0 + wob * 0.05, v * 0.5)).r;
    float strk2 = texture2D(iDetail, vec2(iuv.x * 13.0, v * 1.2 + 0.5)).r;
    // Crystalline grains at two scales.
    vec2 gq = vec2(iuv.x * 190.0, v * 95.0);
    gq.y += dn.r * 3.0; gq.x += dn.r * 4.0;
    float fadeC = 1.0 - smoothstep(0.35, 1.2, length(fwidth(gq)));
    vec2 gh = iH2(floor(gq)), gh2 = iH2(floor(gq * 2.3 + 7.0));
    vec2 gh3 = iH2(floor(mat2(0.8, 0.6, -0.6, 0.8) * gq * 0.55));
    float grain = mix(0.5, gh.x * 0.4 + gh2.y * 0.3 + gh3.x * 0.3, fadeC);
    float fine = texture2D(iDetail, vec2(iuv.x * 12.0, v * 6.0)).b;
    // Irregular seeping front.
    float u = iuv.x + wob * 0.03 + (strk - 0.5) * 0.012;
    float lobe = texture2D(iDetail, vec2(iuv.x, 0.31)).r;
    float front = 0.12 + (lobe - 0.5) * 0.18 - 0.16 * iDrip(u + (strk - 0.5) * 0.02, 9.0, 1.0) - 0.08 * iDrip(u + 0.013, 29.0, 2.0) + (strk - 0.5) * 0.22 + (strk2 - 0.5) * 0.14;
    float depth = v - front + (grain - 0.5) * 0.08;
    float cov = smoothstep(-0.06, 0.14, depth);
    float seep = smoothstep(-0.16, 0.02, depth + (strk2 - 0.5) * 0.15) * 0.3;
    float sat = clamp(cov * (0.9 + 0.1 * strk) + seep * (1.0 - cov), 0.0, 1.0);
    vec3 syrup = mix(vIC.rgb * 1.05 + vec3(0.01, 0.02, 0.0), vIC.rgb * 0.62, smoothstep(0.3, 1.0, v + (strk - 0.5) * 0.5));
    // Rose and gula melaka ribbons poured from the crown.
    float top = smoothstep(0.97, 0.8, v);
    for (int i = 0; i < 2; i++) {
      float n = i == 0 ? 3.0 : 3.0;
      float x = (iuv.x + wob * 0.08 + (strk - 0.5) * 0.015 + v * 0.06 + float(i) * 0.17) * n;
      float id = mod(floor(x), n), h = iH(vec2(id, 9.0 + float(i)));
      float d = abs(fract(x) - 0.5 + (h - 0.5) * 0.2) / n;
      float len = (i == 0 ? 0.4 : 0.25) + fract(h * 3.3) * 0.25;
      float w = (i == 0 ? 0.014 : 0.012) * (0.6 + 1.3 * smoothstep(len, 0.95, v)) * (0.5 + 1.0 * strk2) * (0.6 + 0.8 * dn.r);
      w *= smoothstep(len - 0.08, len + 0.12, v);
      float rb = (1.0 - smoothstep(w * 0.5, w * 1.2 + 0.002, d + (grain - 0.5) * 0.002 + (strk2 - 0.5) * 0.004)) * step(0.0005, w) * top;
      syrup = mix(syrup, i == 0 ? vec3(0.5, 0.04, 0.11) : vec3(0.1, 0.03, 0.006), rb * 0.92);
    }
    // Condensed milk near the crown.
    syrup = mix(syrup, vec3(0.85, 0.8, 0.68), smoothstep(0.86, 1.0, v + (strk - 0.5) * 0.15) * 0.35);
    vec3 iceC = vec3(0.84, 0.87, 0.9);
    iAlb = mix(iceC, syrup, sat);
    float sparkle = step(0.97, gh2.x) * fadeC;
    vec4 clump = texture2D(iDetail, vec2(iuv.x * 6.0, v * 2.6));
    float flake = texture2D(iDetail, vec2(iuv.x * 14.0, v * 7.0)).r;
    iAlb *= mix(1.0, 0.88 + 0.22 * grain, 0.5 + 0.5 * sat) * (0.94 + 0.12 * fine) * (0.84 + 0.3 * (1.0 - clump.a)) * (0.9 + 0.2 * flake);
    iAlb = mix(iAlb, vec3(0.9), sparkle * 0.35);
    iHt = dn.r * 0.012 + grain * 0.0015 * fadeC + (1.0 - clump.a) * 0.008 + flake * 0.006;
    iSlope = (gh - 0.5) * 0.5 * fadeC;
    float wet = smoothstep(0.1, 0.6, depth + (dn.r - 0.5) * 0.5);
    iR = mix(0.7, mix(0.5, 0.32, wet), sat) - sparkle * 0.2;
    iS = 0.35; iEdge = 0.2; iSpec = sat * 0.1 * wet; iThru = 0.25;
  } else if (ip == 14) { // league emblem, uv -1..1
    vec2 p = iuv;
    p = clamp(p, -1.5, 1.5); float disc = 0.8 - length(p);
    float chn = abs(p.x - 0.26 * sin(p.y * 3.6)) - 0.2;
    float e = min(disc, chn);
    float on = iAA(e);
    iHt = on * 0.004;
    iAlb = mix(iAlb, vec3(0.75, 0.7, 0.58), on);
    float ring = iAA(0.03 - abs(length(p) - 0.95));
    iAlb = mix(iAlb, vec3(0.75, 0.7, 0.58), ring);
  } else if (ip == 15) { // crimped seal
    float r = sin(iuv.y * 260.0) * (1.0 - smoothstep(0.004, 0.012, fwidth(iuv.y))); iHt = r * 0.0025; iAlb *= 1.0 + r * 0.18;
  } else if (ip == 16) { // bulb glass
    float fr = abs(dot(normalize(vNormal), normalize(vViewPosition)));
    // Glass envelope glowing amber, with a hot filament band inside.
    vec3 rdir = -normalize(vIV); vec3 o = normalize(vIL);
    float closest = length(o + rdir * max(0.0, -dot(o, rdir)));
    float fil = smoothstep(0.6, 0.1, closest);
    vec3 base = iEmC;
    iEmC = mix(base * vec3(1.0, 0.55, 0.25), mix(base, vec3(1.0, 0.95, 0.8), 0.6), fil);
    iE *= 0.3 + 0.4 * fr * fr + 1.3 * fil;
    iAlb = base * vec3(0.3, 0.2, 0.1); iR = 0.05;
    if (vIP.z <= 0.0) iAlb = vec3(0.2, 0.18, 0.15);
  } else if (ip == 17) { // film
    { float w = 1.0 - abs(texture2D(iDetail, iuv * vec2(2.2, 0.8)).r * 2.0 - 1.0); iHt = w * w * 0.006 + iD.g * 0.002 + iF.g * 0.0006; } iR = 0.06 + 0.1 * iD.g;
  } else if (ip == 18) { // painted graphite steel with handling marks and faint streaks
    float st = texture2D(iDetail, vec2(iuv.x * 6.0, iuv.y * 0.6)).r;
    iAlb *= 0.9 + 0.14 * iD.r + 0.08 * st;
    iR += (iD.r - 0.5) * 0.15 + (st - 0.5) * 0.12 + (iF.r - 0.5) * 0.08;
    iHt = iF.b * 0.0003 * iFade + iD.r * 0.001;
  } else if (ip == 19) {
    iAlb *= 0.85 + 0.3 * iD.r; iHt = iD.r * 0.01;
  } else if (ip == 21) { // worn enamel rim or painted edge: scattered chips down to bare metal
    vec4 cc = texture2D(iDetail, iuv * (iM > 0.3 ? vec2(2.3, 4.0) : vec2(5.0, 9.0)));
    float n = cc.r * 0.55 + iF.r * 0.25 + (1.0 - cc.a) * 0.3;
    float chip = smoothstep(0.9, 0.915, n + (iD.r - 0.5) * 0.3);
    if (iM > 0.3) {
      float w = smoothstep(0.45, 0.65, n);
      iAlb = mix(iAlb * 1.3, vec3(0.4, 0.41, 0.42), w); iR = 0.32; iM = 1.0;
    } else { iAlb = mix(iAlb, vec3(0.08, 0.085, 0.09), chip * 0.9); iR = mix(iR, 0.55, chip); iM = mix(iM, 0.4, chip); iHt = -chip * 0.001; }
  } else if (ip == 23) { // durian thorn; u across the face, v base to tip
    vec4 mo = texture2D(iDetail, iuv * 0.7);
    float fib = texture2D(iDetail, vec2(iuv.x * 3.0, iuv.y * 0.4)).r;
    iAlb *= (0.82 + 0.36 * mo.r) * (0.9 + 0.2 * fib);
    iHt = (mo.r + fib * 0.5) * 0.0025 + iF.r * 0.001;
    // Paler shoulders and a small dry brown point.
    float sh = smoothstep(0.35, 0.85, iuv.y), tipB = smoothstep(0.86, 0.94, iuv.y + (mo.r - 0.5) * 0.1);
    iAlb = mix(mix(iAlb, iAlb * vec3(1.18, 1.1, 0.92), sh), vec3(0.16, 0.1, 0.04), tipB * 0.85);
    iR = mix(iR + (mo.r - 0.5) * 0.2, 0.85, tipB);
    iAo *= 0.85 + 0.15 * smoothstep(0.0, 0.5, iuv.y);
  } else if (ip == 24) { // soft matte paper
    iAlb = vIC.rgb * (0.95 + 0.08 * iF.b);
    iR = 1.0; iHt = iF.r * 0.0015 + iD.r * 0.006; iMatte = 1.0; iThru = 0.5;
  } else if (ip == 26) { // floating ice cube
    iAlb = mix(iAlb, iAlb * 0.6, smoothstep(0.4, 0.8, iD.r)); iHt = iD.r * 0.004; iEdge = 0.6;
  } else if (ip == 25) { // moulded vinyl: longitudinal ribs; u around in metres
    float rib = abs(fract(iuv.x / 0.1021) - 0.5) * 0.1021;
    float rb = (1.0 - smoothstep(0.004, 0.012, rib)) * iS;
    iHt = rb * 0.006; iAlb *= 1.0 - 0.18 * exp(-(rib - 0.014) * (rib - 0.014) * 40000.0) * iS; iHt += iD.r * 0.0015;
    // Scuffs picked up against hulls and quays.
    float scuff = smoothstep(0.62, 0.8, texture2D(iDetail, vec2(iuv.x * 1.5, iuv.y * 5.0) + 0.3).r) * smoothstep(0.4, 0.7, iD.r);
    iAlb = mix(iAlb * (0.94 + 0.08 * iD.r), iAlb * vec3(0.62, 0.6, 0.56), scuff * 0.6);
    iR = vIP.x + (iD.r - 0.5) * 0.14 + scuff * 0.25;
    iS = 0.0; iSpec = 0.2;
  } else if (ip == 22) { // takraw weave shaded on a shell, matching models/sport.ts
    vec3 P = normalize(vIL);
    float px = length(fwidth(P));
    const float HB = 0.3;
    int top = -1; float hT = -9.0, dT = 0.0, dMin = 9.0;
    for (int i = 0; i < 6; i++) {
      vec3 a = iIco(i); float da = dot(P, a); dMin = min(dMin, abs(da));
      if (abs(da) > HB) continue;
      float h = 0.0;
      for (int j = 0; j < 6; j++) if (j != i) { vec3 b = iIco(j); float db = dot(P, b); if (abs(db) < HB) h += iOver(a, b, P); }
      h += float(i) * 0.01;
      if (h > hT) { hT = h; top = i; dT = da; }
    }
    float fadeW = 1.0 - smoothstep(0.02, 0.07, px);
    if (top >= 0) {
      vec3 n = iIco(top), u = normalize(cross(n, vec3(0.3, 0.5, 0.8)));
      float al = atan(dot(P, cross(n, u)), dot(P, u));
      float x = clamp((dT + HB) / (2.0 * HB), 0.0, 0.999) * 6.0, si = floor(x), sx = fract(x) - 0.5;
      float hsh = iH(vec2(si, float(top) + 0.5));
      bool orange = si == 1.0 && top < 5;
      vec3 col = orange ? vec3(0.78, 0.17, 0.02) : vIC.rgb * (0.82 + 0.3 * hsh);
      float fib = textureLod(iDetail, vec2(al * 0.3 + hsh, x * 0.35), 1.0).r;
      col *= 0.85 + 0.3 * fib;
      float gapd = smoothstep(0.5, 0.34, abs(sx));
      float edge = smoothstep(HB, HB - 0.03, abs(dT)) * smoothstep(0.0, 0.03, abs(dT));
      col *= mix(0.86, 0.45 + 0.55 * gapd, fadeW) * (0.6 + 0.4 * edge);
      iPert = n * sx * 1.1 * fadeW;
      iAlb = col; iR = 0.45; iS = 0.0;
    } else {
      vec3 I = -normalize(vIV), Q = normalize(P + I * 1.6);
      float inn = 0.0;
      for (int i = 0; i < 6; i++) if (abs(dot(Q, iIco(i))) < HB) inn = 1.0;
      iAlb = mix(vec3(0.03, 0.025, 0.02), vIC.rgb * 0.25, inn) + vIC.rgb * (1.0 - smoothstep(HB, HB + 0.04, dMin)) * 0.1;
      iAo = 0.15; iR = 0.9; iS = 0.0;
    }
  } else if (ip == 20) { // pressed glass
    float fl = cos(iuv.x * 60.0);
    iHt = fl * 0.004 * smoothstep(0.1, 0.2, iuv.y); iR = 0.04;
    iAlb *= 0.92 + 0.12 * fl;
  }
}
iHt *= vIU.w;
#ifdef ITEM_RICH
{
  int sid = -1; float sk = 0.5, ss = 1.0;
  if (ip == 2) { sid = PBR_TIMBER_GRAIN; sk = 0.5; ss = 2.0; }
  else if (ip == 3 || ip == 7) { sid = PBR_FABRIC; sk = 0.5; }
  else if (ip == 5 || ip == 23) { sid = PBR_BARK; sk = 0.3; ss = 0.3; }
  else if (ip == 6) { sid = PBR_BARK; sk = 0.8; }
  else if (ip == 18 || ip == 21) { sid = PBR_PAINTED_METAL; sk = 0.6; }
  else if (ip == 25) { sid = PBR_PAINT; sk = 0.5; }
  if (sid >= 0) {
    vec2 sc = vec2(ss, ip == 2 ? ss * 0.1 : ss);
    PbrSample ps = pbrSampleLod(sid, iuv * sc, iDx * sc, iDy * sc, 1.0);
    iAlb *= mix(vec3(1.0), ps.rel, sk);
    iR += ps.dRough * sk;
    iTilt += ps.normal * sk * 0.5;
  }
}
#endif
if (vIH < 1.0 && ip != 16 && ip != 8 && ip != 13) {
  // The road hides the lower sky and leaves a little dust.
  float dust = (1.0 - smoothstep(0.0, 0.12, vIH + (iD.r - 0.5) * 0.06)) * 0.18;
  iAlb = mix(iAlb, vec3(0.2, 0.18, 0.15), dust); iR = mix(iR, 0.7, dust);
  iAo *= mix(0.6, 1.0, smoothstep(0.0, 0.3, vIH));
}
diffuseColor.rgb = clamp(iAlb, 0.0, 0.85 + 0.15 * iM);
diffuseColor.rgb *= mix(0.55, 1.0, iAo);
roughnessFactor = clamp(iR, 0.04, 1.0);
metalnessFactor = iM;
`;

const FNORM = /* glsl */`
vec3 iGeoN = normal;
{ vec3 bn = iBump(nonPerturbedNormal, -vViewPosition, iHt);
  iSlope += iTilt;
  if (ip == 4 || ip == 12 || ip == 13 || dot(iTilt, iTilt) > 0.0) {
    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec2 ux = dFdx(iuv), uy = dFdy(iuv);
    vec3 a = cross(dy, normal), b = cross(normal, dx);
    vec3 Tg = a * ux.x + b * uy.x, Bt = a * ux.y + b * uy.y;
    float sc = inversesqrt(max(max(dot(Tg, Tg), dot(Bt, Bt)), 1e-20));
    bn = normalize(bn + (Tg * iSlope.x + Bt * iSlope.y) * sc);
  }
  if (ip == 22) {
    vec3 dl = dFdx(vIL), dm = dFdy(vIL), vl = dFdx(vNormal), vm = dFdy(vNormal);
    vec3 o0 = normalize(vIL), o1 = normalize(dl - o0 * dot(dl, o0) + 1e-7), o2 = cross(o0, o1);
    vec3 w0 = normalize(vNormal), w1 = normalize(vl - w0 * dot(vl, w0) + 1e-7), w2 = cross(w0, w1);
    w2 *= sign(dot(dm, o2) * dot(vm, w2) + 1e-12);
    bn = normalize(w0 + w1 * dot(iPert, o1) + w2 * dot(iPert, o2));
  }
  if (ip != 10 && ip != 16 && ip != 8) normal = bn; }
vec3 iEmis = iEmC * iE * iLook.x;
totalEmissiveRadiance += iEmis;
#ifdef SR_LIT
srPuddleMask = 0.0; srWetMask = 0.4;
#endif
`;

const FMAPS = /* glsl */`
if (iGlass > 0.0) {
  // A ball lens flips what lies behind it; the bend steepens toward the rim.
  bool gh = vIP.z > 0.0;
  float gNV = saturate(dot(nonPerturbedNormal, geometryViewDir));
  vec3 nV = nonPerturbedNormal;
  vec3 gI = -geometryViewDir, g1 = refract(gI, nV, 0.66);
  vec3 ex = nV - 2.0 * dot(nV, g1) * g1;
  vec3 rd = refract(g1, -ex, 1.0 / 0.66);
  if (dot(rd, rd) < 0.1) rd = reflect(g1, -ex);
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  vec3 tr = getIBLRadiance(vec3(0, 0, 1), normalize(mix(gI, rd, 0.6)), 0.03);
  #else
  vec3 tr = vec3(0.2, 0.25, 0.3);
  #endif
  // Dark inner ring, a brighter refracted lip outside it.
  float ring = 1.0 - 0.8 * exp(-(gNV - 0.42) * (gNV - 0.42) / 0.025);
  float lip = smoothstep(0.3, 0.12, gNV) * smoothstep(0.0, 0.08, gNV);
  vec2 cp = nV.xy - vec2(0.22, -0.62);
  float caust = exp(-dot(cp * vec2(2.6, 5.0), cp * vec2(2.6, 5.0)));
  caust += 0.5 * exp(-(gNV - 0.55) * (gNV - 0.55) / 0.006) * smoothstep(-0.1, -0.6, nV.y);
  // Fixed studio-like window reflected in the dome keeps tin marbles glassy anywhere.
  vec2 wd = nV.xy - vec2(-0.38, 0.45);
  float win = smoothstep(0.16, 0.06, length(wd * vec2(1.0, 1.6)));
  float gain = iLook.x;
  totalEmissiveRadiance += tr * iGlassTint * (gh ? 0.75 : 0.9) * ring * (0.35 + 0.65 * smoothstep(0.0, 0.3, gNV));
  totalEmissiveRadiance += iGlassTint * (caust * (gh ? 0.7 : 0.6) + lip * 0.2 + (gh ? 0.06 * gNV * gNV : 0.0)) * gain;
  totalEmissiveRadiance += vec3(1.0) * win * (gh ? 0.5 : 1.6) * gain;
}
`;

const FAOMAP = /* glsl */`
reflectedLight.indirectDiffuse *= iAo;
reflectedLight.indirectSpecular *= mix(1.0, iAo, 0.9);
reflectedLight.directSpecular *= mix(1.0, iAo, 0.7);
{
  #ifdef RE_IndirectDiffuse
  vec3 irr = irradiance;
  #else
  vec3 irr = vec3(0.3);
  #endif
  vec3 L = irr * 0.3183;
  vec3 sunL = pSunC * 0.3183;
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  // Translucency for cloth, ice and liquid: light wraps around into the shadow side.
  if (iS > 0.0 && ip != 17 && ip != 20) {
    reflectedLight.indirectDiffuse += iAlb * iS * (L * 0.4 + reflectedLight.directDiffuse * 0.35 + sunL * 0.12 * iAlb) * iAo;
  }
  // Sunlight passing through thin cloth and paper.
  if (iThru > 0.0) reflectedLight.directDiffuse += iAlb * iAlb * 1.6 * sunL * (ip == 3 ? 0.5 : saturate(-dot(iGeoN, pSunL))) * iThru * 0.8;
  if (ip == 3) { reflectedLight.directSpecular *= 0.3; reflectedLight.indirectSpecular *= 0.5; }
  if (iBrush > 0.0) {
    // Anisotropic streak across circumferential brushing.
    vec3 Tg = normalize(cross(vec3(0.0, 1.0, 0.0), iGeoN) + 1e-5), H = normalize(normalize(vViewPosition) + normalize(vec3(-0.6, 0.5, 0.6)));
    float th = dot(Tg, H);
    reflectedLight.indirectSpecular += iAlb * exp(-th * th * 40.0) * iBrush * (L + 0.2);
  }
  if (iMatte > 0.0) { reflectedLight.directSpecular *= 0.1; reflectedLight.indirectSpecular *= 0.1; }
  if (iSpec > 0.0) {
    // Broad sheen on wet film.
    vec3 rv = reflect(-normalize(vViewPosition), normal);
    float box = smoothstep(0.12, 0.0, abs(rv.x + 0.75)) * smoothstep(-0.3, 0.1, rv.y) * smoothstep(0.7, 0.3, rv.y) + 0.5 * smoothstep(0.85, 0.97, dot(rv, normalize(vec3(0.8, 0.1, 0.4))));
    reflectedLight.indirectSpecular += vec3(1.0, 0.97, 0.93) * box * iSpec * (dot(L, vec3(0.33)) * 0.4);
  }
  float iNV = saturate(abs(dot(iGeoN, normalize(vViewPosition))));
  if (iEdge > 0.0) reflectedLight.indirectDiffuse += (iAlb * 0.7 + 0.25) * iEdge * pow(1.0 - iNV, 2.0) * L * 1.6;
  if (iSheen > 0.0) reflectedLight.indirectDiffuse += mix(iAlb, vec3(0.6), 0.4) * iSheen * pow(1.0 - iNV, 3.0) * (L + sunL * 0.15) * 0.5;
  // Bounce from the sunlit road onto the lower body.
  if (vIH < 1.0) reflectedLight.indirectDiffuse += material.diffuseContribution * sunL * max(dot(upV, pSunL), 0.0) * 0.08 * (1.0 - max(dot(iGeoN, upV), 0.0)) * iAo;
  // Restrained separation at distance and after dark.
  vec3 V = normalize(vViewPosition);
  float dist = length(vViewPosition);
  float rim = pow(1.0 - saturate(dot(iGeoN, V)), 3.0);
  rim *= 1.0 - iS * 0.7; if (iMatte > 0.0 || ip == 13 || ip == 4) rim *= 0.3;
  float farK = smoothstep(8.0, 40.0, dist);
  float far = mix(0.03, 0.35, farK);
  vec3 rc = mix(vec3(1.0, 0.97, 0.92), clamp(vIC.rgb * 2.5, 0.0, 1.0), 0.45);
  if (ip == 22 || ip == 2) rim *= step(0.3, iAo);
  totalEmissiveRadiance += rc * rim * far * iLook.y * (0.4 + 0.6 * iAo) * (1.0 - iGlass);
  totalEmissiveRadiance += diffuseColor.rgb * (iLook.w * 0.16 + 0.08 * farK) * iLook.x * iAo * (1.0 - iGlass);
  if (iGlass > 0.0) {
    // Periodic glint: a hot highlight fixed in view space.
    float ph = fract(iTime + vIT.w * 3.7);
    float gl = smoothstep(0.0, 0.06, ph) * smoothstep(0.2, 0.06, ph);
    vec3 gd = normalize(vec3(-0.45, 0.55, 0.7));
    float g = saturate(dot(nonPerturbedNormal, gd));
    if (vIP.z > 0.0) totalEmissiveRadiance += vec3(1.0, 0.98, 0.92) * (pow(g, 900.0) * 60.0 + pow(g, 120.0) * 1.5) * gl;
  }
}
`;

const FFILM = /* glsl */`
{
  vec3 V = normalize(vViewPosition);
  float fr = pow(1.0 - saturate(abs(dot(iGeoN, V))), 3.0);
  float haze = 0.07 + 0.1 * (1.0 - iD.g);
  float al = clamp(haze * (0.6 + iS * 2.0) + fr * 0.3, 0.0, 0.8);
  vec3 lit = totalDiffuse * al * 0.7 + min(totalSpecular, vec3(2.5)) * 0.9;
  if (ip == 20) {
    // Glass walls: clear face-on, bright and denser where the wall turns away.
    float g = pow(1.0 - saturate(abs(dot(normal, V))), 2.5);
    float fl = pow(0.5 + 0.5 * cos(iuv.x * 60.0), 6.0) * smoothstep(0.15, 0.3, iuv.y);
    al = clamp(0.06 + iS * 0.4 + g * 0.4 + fl * 0.08, 0.0, 0.8);
    lit = (totalDiffuse * 0.3 + 0.03 * iLook.x) * (0.06 + g * 0.45 + fl * 0.1 + iS * 0.22) + min(totalSpecular, vec3(3.0));
  }
  gl_FragColor = vec4(lit, al);
}
`;

/** Splice code in right after the sun has been shaded, exposing its direction and shadowed colour. */
function afterSun(f: string, code?: string) {
  const begin = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_begin;
  const hook = begin.indexOf('#ifndef SR_NO_DIRECT');
  const grab = `vec3 pSunL = vec3(0.0, 1.0, 0.0), pSunC = vec3(0.0);
#if ( NUM_SUN_LIGHTS > 0 ) || ( NUM_DIR_LIGHTS > 0 )
pSunL = directLight.direction; pSunC = directLight.color;
#endif
${code === undefined ? '' : code + '\n'}`;
  return f.replace('#include <lights_fragment_begin>', hook < 0 ? begin + '\n' + grab : begin.slice(0, hook) + grab + begin.slice(hook));
}

function patch(sh: THREE.WebGLProgramParametersWithUniforms, rich = false) {
  let v = sh.vertexShader;
  v = injectChunk(v, 'common', VPARS + 'varying vec4 vIT; varying vec4 vIG; varying float vIH;\n' + VFN);
  v = injectChunk(v, 'beginnormal_vertex', 'vec3 iPos = vec3(position); iDeform(iPos, objectNormal);');
  v = injectChunk(v, 'begin_vertex', 'transformed = iPos;\n' + VOUT);
  sh.vertexShader = v;
  let f = sh.fragmentShader;
  if (rich) f = injectChunk(f, 'common', pbrGlsl);
  f = injectChunk(f, 'common', FPARS);
  f = injectChunk(f, 'metalnessmap_fragment', FSURF);
  f = injectChunk(f, 'emissivemap_fragment', FNORM);
  f = afterSun(f);
  f = injectChunk(f, 'lights_fragment_maps', FMAPS);
  f = injectChunk(f, 'aomap_fragment', FAOMAP);
  sh.fragmentShader = f;
}

/** The baked pickups' half of a shared program. */
export interface BakedHalf {
  deform: string; out: string; surf: string; norm: string; sun: string; light: string;
  glassSurf: string; glassOut: string;
  maps: Record<string, THREE.IUniform>;
}
let half: BakedHalf | null = null;

function sharedPatch(sh: THREE.WebGLProgramParametersWithUniforms, b: BakedHalf, glass: boolean) {
  const head = 'uniform float uItemBaked;\n' + ALIASES;
  let v = injectChunk(sh.vertexShader, 'common', VPARS + 'varying vec4 vIT; varying vec4 vIG; varying float vIH;\n' + head + VFN);
  v = injectChunk(v, 'beginnormal_vertex', `vec3 iPos = vec3(position);\n${either(`vec4 bTanIn = vec4(iPbr.y, iPbr.w, iRig.z, iRig.w);\n${b.deform}\niPos = bPos;`, 'iDeform(iPos, objectNormal);', true)}`);
  sh.vertexShader = injectChunk(v, 'begin_vertex', 'transformed = iPos;\n' + either(b.out, VOUT));
  // The albedo map takes the detail map's unit: Apple GPUs allow 16 samplers.
  let f = injectChunk(sh.fragmentShader, 'common', FPARS + head + (glass ? '' : '#define bAlb iDetail\nuniform sampler2D bOrm;\n'));
  if (glass) {
    // Glass keeps only front faces and stays dry, as its own program did.
    f = injectChunk(f, 'clipping_planes_fragment', `if (${PICK} && !gl_FrontFacing) discard;`);
    f = injectChunk(f, 'metalnessmap_fragment', either(b.glassSurf, FSURF, true));
    f = injectChunk(f, 'emissivemap_fragment', either('#ifdef SR_LIT\nsrPuddleMask = 0.0; srWetMask = 0.0;\n#endif', FNORM, true));
    f = afterSun(f);
    f = injectChunk(f, 'lights_fragment_maps', `if (!(${PICK})) {\n${FMAPS}\n}`);
    f = injectChunk(f, 'aomap_fragment', `if (!(${PICK})) {\n${FAOMAP}\n}`);
    sh.fragmentShader = injectChunk(f, 'opaque_fragment', either(b.glassOut, FFILM));
    return;
  }
  f = injectChunk(f, 'metalnessmap_fragment', either(b.surf, FSURF, true));
  f = injectChunk(f, 'emissivemap_fragment', either(b.norm, FNORM, true));
  f = afterSun(f, b.sun);
  f = injectChunk(f, 'lights_fragment_maps', `if (!(${PICK})) {\n${FMAPS}\n}`);
  sh.fragmentShader = injectChunk(f, 'aomap_fragment', either(b.light, FAOMAP));
}

const solidMats: (THREE.MeshStandardMaterial | null)[] = [null, null];
let filmMat: THREE.MeshStandardMaterial | null = null, depthMat: THREE.MeshDepthMaterial | null = null;

const pair: { m?: THREE.Material; split: boolean }[] = [{ split: false }, { split: false }];
const layers = (m: THREE.Material) => m.customProgramCacheKey().split('|').slice(2).join('|');
let probing = false;
/** Whether another system layered a patch over only one of the pair, which keeps them apart anyway. */
function split(i: number): boolean {
  const p = pair[i], a = i ? filmMat : solidMats[0], b = p.m;
  if (probing || !a || !b) return p.split;
  probing = true;
  const now = layers(a) !== layers(b);
  probing = false;
  if (now !== p.split) { p.split = now; a.needsUpdate = b.needsUpdate = true; }
  return now;
}

/** Patch a material with the shared program, or with its own when merging is off. */
export function patchItems(m: THREE.Material, own: { id: string; uniforms: Record<string, THREE.IUniform>; apply(sh: THREE.WebGLProgramParametersWithUniforms): void }, glass: boolean, baked: boolean) {
  if (baked) pair[+glass].m = m;
  const on = () => (mergeShaders() && half && !split(+glass) ? half : null);
  patchMaterial(m, {
    get id() { return on() ? (glass ? 'items-film-shared-1' : 'items-uber-shared-1') : own.id; },
    uniforms: own.uniforms,
    apply: (sh) => {
      const b = on();
      if (!b) return own.apply(sh);
      Object.assign(sh.uniforms, itemUniforms, { uItemBaked: { value: baked ? 1 : 0 } });
      if (!glass) Object.assign(sh.uniforms, { bOrm: b.maps.bOrm, iDetail: baked ? b.maps.bAlb : itemUniforms.iDetail });
      sharedPatch(sh, b, glass);
    },
  });
}

/** Offer the baked half. Materials made earlier pick it up on their next compile. */
export function shareWithBaked(b: BakedHalf | null) {
  if (b === half) return;
  half = b;
  if (b) itemUniforms.iDetail.value = detailTex();
  for (const m of [solidMats[0], filmMat]) if (m) m.needsUpdate = true;
}
const patchSolid = (m: THREE.Material) => patchItems(m, { id: 'items-uber-2', uniforms: itemUniforms, apply: (sh) => patch(sh) }, false, false);
const patchFilm = (m: THREE.Material) => patchItems(m, { id: 'items-film-1', uniforms: itemUniforms, apply: (sh) => { patch(sh); sh.fragmentShader = injectChunk(sh.fragmentShader, 'opaque_fragment', FFILM); } }, true, false);

/** `rich` adds shared scanned detail, for high and ultra. */
export function itemMaterial(svc?: MaterialService, rich = false): THREE.MeshStandardMaterial {
  const i = rich ? 1 : 0;
  if (solidMats[i]) return solidMats[i]!;
  itemUniforms.iDetail.value = detailTex();
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  m.name = rich ? 'items-rich' : 'items-uber';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '', ...(rich ? { ITEM_RICH: '' } : {}) };
  if (rich) {
    patchMaterial(m, { id: `${m.name}-2`, uniforms: { ...itemUniforms, ...pbrUniforms }, apply: (sh) => patch(sh, rich) });
    return (solidMats[i] = adoptMaterial(m, svc, { wettable: 0.4 }));
  }
  patchSolid(m);
  return (solidMats[i] = adoptMaterial(m, svc, { wettable: 0.4 }, mergeShaders()));
}

export function filmMaterial(): THREE.MeshStandardMaterial {
  if (filmMat) return filmMat;
  itemUniforms.iDetail.value = detailTex();
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, forceSinglePass: true });
  m.name = 'items-film';
  m.userData.shared = true;
  patchFilm(m);
  return (filmMat = m);
}

export function itemDepthMaterial(): THREE.MeshDepthMaterial {
  if (depthMat) return depthMat;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.userData.shared = true;
  patchMaterial(m, { id: 'items-depth-1', uniforms: { iTime: itemUniforms.iTime }, apply: (sh) => {
    sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VHEAD + VFN), 'begin_vertex', 'vec3 iN = vec3(0, 1, 0); iDeform(transformed, iN);');
  } });
  return (depthMat = m);
}
