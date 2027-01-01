import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO } from '../../../core/assets-io';
import { guardedRead } from '../../../core/guardedAsset';
import type { ChannelMaterial, LayerHost } from '../kit/layer';
import { SITE_H, SITE_W, STRETCH } from './hero-surf';
import { SCANS, type Scan } from './scans';

const LAYERS: Scan[] = Object.values(SCANS);
const N = LAYERS.length;
export const HERO_ASSETS = ['roads/ground/albedo.ktx2', 'roads/ground/data.ktx2'];

const VERT_PARS = /* glsl */`
attribute vec2 surf;
attribute vec4 color;
varying vec3 hW;
varying vec3 hWn;
varying vec4 hUv;
varying vec4 hCol;
varying vec2 hX;
`;
const VERT_MAIN = /* glsl */`
{
  vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
  #endif
  hW = (modelMatrix * wp).xyz; hWn = normalize(mat3(modelMatrix) * wn);
  float wash = step(1023.5, surf.x), glow = step(511.5, surf.x - wash * 1024.0), rest = surf.x - wash * 1024.0 - glow * 512.0;
  float site = step(255.5, rest), code = rest - site * 256.0, lift = floor(code / 32.0 + 0.001);
  hUv = vec4(uv, code - lift * 32.0, site);
  hCol = vec4(color.rgb * 2.0, color.a);
  hX = vec2(surf.y, glow + wash * 2.0);
  if (lift > 0.0) {
    float dist = -mvPosition.z;
    vec4 b = projectionMatrix * vec4(mvPosition.xyz * (1.0 - lift * (0.0005 + 0.015 / max(dist, 1.0))), 1.0);
    gl_Position.z = b.z / b.w * gl_Position.w;
  }
}
`;

const f3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
const FRAG_PARS = /* glsl */`
uniform mediump sampler2DArray hAlbT;
uniform mediump sampler2DArray hDatT;
uniform sampler2D hSite;
uniform float hNightU; uniform float hWetU; uniform float hTimeU; uniform float hWater;
varying vec3 hW; varying vec3 hWn; varying vec4 hUv; varying vec4 hCol; varying vec2 hX;
const float hScale[${N}] = float[${N}](${LAYERS.map((l) => (1 / l.metres).toFixed(4)).join(', ')});
const vec3 hMean[${N}] = vec3[${N}](${LAYERS.map((l) => f3(l.albedo)).join(', ')});
const float hRoughL[${N}] = float[${N}](${LAYERS.map((l) => l.rough.toFixed(3)).join(', ')});
#define H_MASK ${N}.0
vec2 hDx, hDy; vec3 hWx, hWy;
vec3 hAlb; float hR, hM, hAO, hH, hPor, hGloss; vec2 hN; vec3 hEmit;

float hHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030) + vec2(0.137, 0.071)); vec3 q = fract(vec3(p.xyx) * 443.897); q += dot(q, q.yzx + 19.19); return fract((q.x + q.y) * q.z); }
float hLine(float d, float w, float f) { f = max(f, 1e-4); float e = max(w, f * 0.5); return (1.0 - smoothstep(e - f * 0.5, e + f * 0.5, d)) * min(1.0, w * 2.0 / f + 0.1); }

void hScan(int l, vec2 p, float bump) {
  float s = hScale[l];
  vec3 c = vec3(p * s, float(l));
  hAlb = textureGrad(hAlbT, c, hDx * s, hDy * s).rgb;
  vec4 d = textureGrad(hDatT, c, hDx * s, hDy * s);
  hN = (d.rg * 2.0 - 1.0) * bump; hR = d.b; hAO = d.a; hH = clamp(0.5 + (d.a - 0.85) * 2.0, 0.0, 1.0);
}
/** Recolour the current scan to a target mean. */
void hTone(int l, vec3 t) { hAlb *= t / hMean[l]; }

/** Random rubble: returns (distance to the joint, cell tone) and the offset from the stone's centre. */
vec2 hRubble(vec2 p, out vec2 off) {
  vec2 c = floor(p), l = fract(p), best = c; float d1 = 9.0, d2 = 9.0; off = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), k = c + g;
    vec2 o = g + 0.15 + 0.7 * vec2(hHash(k), hHash(k + 17.3)) - l;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; best = k; off = -o; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d2) - sqrt(d1), hHash(best + 5.1));
}
/** One slab of a coursed layout. */
struct Slab { vec2 id; vec2 l; vec2 sz; };
Slab hSlab(vec2 p, vec2 sz, float bond) {
  float row = floor(p.y / sz.y);
  float cx = p.x / sz.x + fract(row * bond);
  return Slab(vec2(floor(cx), row), vec2(fract(cx), fract(p.y / sz.y)), sz);
}
/** Shade a slab: per-unit scan offset, tone, tilt, bevelled arris and recessed joint. */
void hPave(Slab s, vec2 p, int l, vec3 col, float vary, float rough, float jw, vec3 mac) {
  vec2 fw = abs(hDx) + abs(hDy);
  float f = max(fw.x, fw.y);
  float h1 = hHash(s.id), h2 = hHash(s.id + 41.7);
  float lod = clamp(1.7 - f / min(s.sz.x, s.sz.y) * 2.0, 0.0, 1.0);
  vec2 e = min(s.l, 1.0 - s.l) * s.sz;
  hScan(l, p + vec2(h1, h2) * 7.0, 0.8);
  hTone(l, col);
  float t = (h1 - 0.5) * vary + (step(0.95, h2) * 0.5 - step(h2, 0.05) * 0.6) * vary;
  hAlb *= 1.0 + t * lod;
  hAlb *= mix(vec3(1.0), h2 > 0.5 ? vec3(1.04, 1.0, 0.95) : vec3(0.97, 1.0, 1.03), lod);
  float chip = (mac.g - 0.5) * 0.01;
  float joint = max(hLine(e.x + chip, jw, fw.x), hLine(e.y + chip, jw, fw.y)) * lod;
  float em = min(e.x, e.y);
  float rim = (1.0 - smoothstep(0.0, 0.06, em)) * lod;
  float bw = 0.012;
  vec2 bev = vec2(e.x < bw ? sign(s.l.x - 0.5) * (1.0 - e.x / bw) : 0.0, e.y < bw ? sign(s.l.y - 0.5) * (1.0 - e.y / bw) : 0.0);
  hN = (hN + bev * 0.5 + (vec2(h1, h2) - 0.5) * 0.02) * lod;
  hAlb *= (1.0 - rim * 0.1) * mix(1.0, 0.35, joint) * mix(0.96, 1.0, lod);
  hAO *= 1.0 - joint * 0.5;
  hR = rough + (hR - hRoughL[l]) * 0.8 + (h1 - 0.5) * 0.12 * lod + joint * 0.4;
  hH = mix(0.6, 0.1, joint);
}
`;

const FRAG_SURF = /* glsl */`
hDx = dFdx(hUv.xy); hDy = dFdy(hUv.xy); hWx = dFdx(hW); hWy = dFdy(hW);
hAlb = vec3(0.2); hR = 0.8; hM = 0.0; hAO = 1.0; hH = 0.5; hPor = 0.4; hGloss = 0.0; hN = vec2(0.0); hEmit = vec3(0.0);
float hLight = 0.0, hSiteAO = 1.0;
#ifdef SR_LIT
float hNight = max(hNightU, srNight);
#else
float hNight = hNightU;
#endif
{
  int id = int(hUv.z + 0.5);
  vec2 p = hUv.xy;
  bool up = abs(hWn.y) < 0.6;
  vec2 fw = abs(hDx) + abs(hDy);
  float f = max(max(fw.x, fw.y), 1e-4);
  vec2 mp = up ? vec2(hW.x + hW.z, hW.y) : hW.xz;
  vec3 mac = textureGrad(hAlbT, vec3(mat2(0.8, 0.6, -0.6, 0.8) * mp / 37.0, H_MASK), hWx.xz / 37.0, hWy.xz / 37.0).rgb;
  vec4 site = vec4(1.0, 0.0, 0.0, 0.0);
  if (hUv.w > 0.5) site = textureLod(hSite, (hW.xz - vec2(${STRETCH.minX.toFixed(1)}, ${STRETCH.minZ.toFixed(1)})) / vec2(${(STRETCH.maxX - STRETCH.minX).toFixed(1)}, ${(STRETCH.maxZ - STRETCH.minZ).toFixed(1)}), 0.0);
  hSiteAO = site.r; hLight = site.b + mod(floor(hX.y + 0.5), 2.0) * 0.22;

  if (id <= 4) {
    Slab s; int l = 1; vec3 col = vec3(0.22); float vary = 0.16, rough = 0.6, jw = 0.004;
    if (id == 0) {
      // Fullerton Square: 600 mm buff slabs, grey bands every 6 m
      vec2 c = floor(p / 0.6), k = mod(c, 10.0);
      s = hSlab(p, vec2(0.6), 0.0);
      l = 0; col = vec3(0.27, 0.215, 0.16); vary = 0.12; hGloss = 0.35;
      if (k.x < 1.0 || k.y < 1.0) { l = 1; col = vec3(0.11, 0.112, 0.115); vary = 0.08; rough = 0.5; hGloss = 0.6; }
      else if (k.x < 2.0 || k.y < 2.0 || k.x > 8.0 || k.y > 8.0) col = vec3(0.3, 0.255, 0.2);
    } else if (id == 1) {
      // One Fullerton promenade: 900 x 450 pale granite with a dark cross band
      float u = mod(p.x, 7.2);
      if (u < 0.6) { s = hSlab(p.yx, vec2(1.2, 0.6), 0.0); col = vec3(0.1, 0.1, 0.1); hGloss = 0.6; }
      else { s = hSlab(p - vec2(0.6, 0.0), vec2(1.1, 0.6), 0.5); col = vec3(0.25, 0.24, 0.222); hGloss = 0.4; }
      rough = 0.55;
    } else if (id == 2) {
      // Clifford Square: large pale slabs framed by a reddish course
      vec2 c = mod(p, 9.6);
      if (c.x < 0.4 || c.y < 0.4) { s = hSlab(p, vec2(0.8), 0.0); l = 0; col = vec3(0.2, 0.115, 0.085); }
      else { s = hSlab(p - 0.4, vec2(1.15, 0.575), 0.5); col = vec3(0.28, 0.272, 0.255); vary = 0.1; }
      rough = 0.52; hGloss = 0.5;
    } else if (id == 3) {
      float u = mod(p.x, 4.8);
      if (u < 0.3) { s = hSlab(p.yx, vec2(1.2, 0.3), 0.0); s.l.y = u / 0.3; col = vec3(0.11); }
      else { s = hSlab(p - vec2(0.3, 0.0), vec2(0.9, 0.6), 0.5); col = vec3(0.215, 0.21, 0.2); }
      hGloss = 0.4;
    } else {
      s = hSlab(p, vec2(0.6, 0.3), 0.5); l = 0; col = vec3(0.22, 0.19, 0.155); vary = 0.22; rough = 0.7; jw = 0.006; hGloss = 0.15;
    }
    hPave(s, p, l, col, vary, rough, jw, mac);
    // weathering: broad drift, stains, grime gathered at edges, gum spots
    float stain = smoothstep(0.55, 0.85, mac.g);
    hAlb *= (0.9 + 0.2 * mac.r) * (1.0 - stain * 0.14);
    float grime = clamp(site.g * (0.55 + mac.g * 0.9), 0.0, 1.0);
    hAlb = mix(hAlb, hAlb * vec3(0.55, 0.53, 0.48), grime);
    hR += grime * 0.15 - (1.0 - site.g) * smoothstep(0.5, 0.8, mac.r) * 0.08;
    if (f < 0.03) {
      vec2 q = hW.xz / 9.0;
      float gum = textureGrad(hDatT, vec3(q, H_MASK), hWx.xz / 9.0, hWy.xz / 9.0).b * smoothstep(0.35, 0.6, mac.r);
      hAlb *= 1.0 - gum * 0.55;
    }
  } else if (id <= 7) {
    int l = id == 5 ? 4 : id == 6 ? 5 : 6;
    // anti-tiling: two rotated samplings blended by the drift mask
    float s = hScale[l];
    mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec2 q = R * p * 0.83 + 3.7;
    hScan(l, p, 1.0);
    float w = smoothstep(0.42, 0.58, mac.r + (hAO - 0.8) * 0.3);
    if (w > 0.0) {
      vec3 b = textureGrad(hAlbT, vec3(q * s, float(l)), R * hDx * s * 0.83, R * hDy * s * 0.83).rgb;
      hAlb = mix(hAlb, b, w);
    }
    hPor = 0.9;
    if (id == 5) {
      hAlb *= mix(vec3(1.18, 1.08, 0.95), vec3(0.85, 0.95, 0.95), mac.r) * (0.85 + 0.3 * mac.g);
      // worn, shaded turf along edges
      hAlb = mix(hAlb, vec3(0.1, 0.085, 0.05) * (0.5 + hAO * 0.6), clamp(site.g * (mac.g * 1.2), 0.0, 0.7));
    } else hAlb *= 0.85 + 0.3 * mac.r;
  } else if (id <= 13 || id == 23 || id == 24) {
    int l = id == 9 ? 0 : id == 10 || id == 11 || id >= 23 ? 2 : id == 12 ? 3 : 1;
    if (id >= 23) {
      hPave(hSlab(p, id == 24 ? vec2(1.05, 0.38) : vec2(0.9, 0.28), 0.5), p, 2, hMean[2], id == 24 ? 0.3 : 0.2, 0.8, 0.006, mac);
    } else hScan(l, p, id == 13 ? 0.15 : 1.0);
    if (id == 13) { hTone(1, vec3(0.035, 0.036, 0.04)); hAlb = mix(vec3(0.035, 0.036, 0.04), hAlb, 0.5); hR = 0.22; hPor = 0.1; }
    if (id == 8 || id == 9) { hR += 0.05; hGloss = 0.2; }
    hAlb *= 0.92 + 0.16 * mac.r;
    if (up && id != 13 && id != 11 && id != 24) {
      float st = textureGrad(hAlbT, vec3(vec2((hW.x - hW.z) / 7.0, hW.y / 9.0), H_MASK), vec2(f / 7.0, 0.0), vec2(0.0, f / 9.0)).b;
      hAlb *= 0.8 + 0.4 * st;
      float foot = 1.0 - smoothstep(0.0, 0.35 + (mac.g - 0.5) * 0.4, hX.x);
      hAlb = mix(hAlb, hAlb * vec3(0.6, 0.58, 0.52), foot * 0.8);
    }
  } else if (id == 14) {
    hScan(3, p * vec2(0.3, 3.0), 0.1); hAlb = vec3(0.62, 0.62, 0.61) * (0.9 + 0.2 * mac.r); hM = 1.0; hR = 0.3 + (mac.g - 0.5) * 0.2; hAO = 1.0; hPor = 0.0;
  } else if (id == 15) {
    hScan(3, p, 0.3); hAlb = vec3(0.03, 0.036, 0.033) * (0.8 + 0.5 * mac.g); hM = 0.3; hR = 0.45 + (mac.g - 0.5) * 0.3; hAO = 1.0; hPor = 0.0;
  } else if (id == 16) {
    vec2 a = hW.xz * 0.35 + vec2(hTimeU * 0.05, hTimeU * 0.03), b = hW.xz * 0.5 - vec2(hTimeU * 0.04, -hTimeU * 0.06);
    vec2 n1 = textureGrad(hDatT, vec3(a, H_MASK), hWx.xz * 0.35, hWy.xz * 0.35).rg, n2 = textureGrad(hDatT, vec3(b, H_MASK), hWx.xz * 0.5, hWy.xz * 0.5).rg;
    hAlb = vec3(0.02, 0.035, 0.04); hR = 0.06; hN = (n1 + n2 - 1.0) * 0.5; hPor = 0.0;
    hEmit = vec3(0.5, 0.7, 1.0) * 0.012 * hNight;
  } else if (id == 17) {
    // aerated jet: streaks racing upward, breaking up toward the silhouette
    vec2 q = vec2(p.x * 1.5, p.y * 0.7 - hTimeU * 1.2);
    vec4 d = textureGrad(hDatT, vec3(q, H_MASK), hDx, hDy);
    float a = smoothstep(0.25, 0.75, d.r * 0.6 + d.g * 0.4);
    float t = hX.x - 1.0;
    if (t > -0.01) {
      float face = abs(dot(normalize(hWn), normalize(cameraPosition - hW)));
      float keep = face * 1.6 + (a - 0.5) * 0.9 - t * 0.35;
      float dith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (keep < dith * 0.9) discard;
    }
    hAlb = mix(vec3(0.58, 0.62, 0.65), vec3(0.82), a); hR = 0.7; hAO = 0.9 + 0.1 * a; hN = (d.rg - 0.5) * 0.5; hPor = 0.0;
    hEmit = vec3(0.7, 0.8, 0.9) * 0.12 * (1.0 - hNight) + vec3(0.7, 0.82, 1.0) * (0.02 + 0.025 * a) * (1.0 - clamp(t, 0.0, 1.0) * 0.6) * hNight;
  } else if (id == 18) {
    hAlb = vec3(0.3, 0.29, 0.27); hR = 0.4; hPor = 0.0;
    hEmit = vec3(1.0, 0.72, 0.45) * hX.x * smoothstep(0.2, 0.7, hNight);
  } else if (id == 19) {
    hScan(5, p * vec2(0.08, 2.0), 0.3); hAlb = vec3(0.16, 0.09, 0.05) * (0.6 + hAlb.r * 5.0); hR = 0.6; hAO = 1.0;
  } else if (id == 25) {
    hAlb = vec3(0.025); hR = 0.85; hPor = 0.0;
  } else if (id == 26) {
    hScan(3, p, 0.4); hTone(3, vec3(0.4)); hR = 0.5; hPor = 0.1;
  } else if (id == 27 || id == 28) {
    hScan(3, p * 0.8, 1.0); hTone(3, vec3(0.23, 0.222, 0.208)); hR = 0.85; hPor = 0.6;
    hAlb *= (0.85 + 0.3 * mac.r) * (1.0 - smoothstep(0.55, 0.85, mac.g) * 0.15);
    if (up) {
      float st = textureGrad(hAlbT, vec3(vec2((hW.x - hW.z) / 7.0, hW.y / 9.0), H_MASK), vec2(f / 7.0, 0.0), vec2(0.0, f / 9.0)).b;
      hAlb *= 0.8 + 0.4 * st;
      if (id == 27) hAlb = mix(hAlb, hAlb * vec3(0.6, 0.58, 0.52), (1.0 - smoothstep(0.0, 0.35 + (mac.g - 0.5) * 0.4, hX.x)) * 0.8);
    }
  } else if (id == 29) {
    hScan(0, p, 1.0); hTone(0, vec3(0.22, 0.1, 0.07)); hR = 0.8;
  } else if (id == 30) {
    // rough random granite: mottled stones of mixed size in dark mortar
    const float S = 0.24;
    vec2 q = p / vec2(S * 1.25, S);
    float lod = clamp(1.6 - f / S * 2.2, 0.0, 1.0);
    hScan(2, p * 0.7, 1.4);
    vec3 base = vec3(0.17, 0.15, 0.125);
    hTone(2, base);
    vec3 grain = textureGrad(hAlbT, vec3(p / 5.0, H_MASK), hDx / 5.0, hDy / 5.0).rgb;
    vec3 mean = base * (0.75 + 0.5 * grain.r);
    if (lod > 0.0) {
      vec2 off; vec2 r = hRubble(q + (grain.rg - 0.5) * 0.9, off);
      float joint = 1.0 - smoothstep(0.02, 0.1 + f / S, r.x);
      vec3 stone = hAlb * (0.7 + 0.65 * r.y) * mix(vec3(1.12, 1.0, 0.86), vec3(0.9, 0.97, 1.05), fract(r.y * 7.0));
      stone = mix(stone, base * 0.55, joint * 0.6);
      hAlb = mix(mean, stone, lod);
      hN += off * 0.25 * lod; hAO *= 1.0 - joint * 0.4 * lod;
    } else hAlb = mean;
    hAlb *= 0.8 + 0.4 * mac.r;
    hR = 0.88; hPor = 0.6;
  } else if (id == 22) {
    hAlb = vec3(0.05, 0.048, 0.046) * (0.7 + 0.6 * mac.g); hM = 0.5; hR = 0.55; hPor = 0.0;
  } else {
    hScan(3, p, 1.0); hTone(3, id == 21 ? vec3(0.15, 0.142, 0.128) : vec3(0.07, 0.066, 0.06)); hR = 0.95;
  }
  if (id == 11 || id == 21 || id == 24 || id == 28 || id == 30) {
    // weathered quay: runoff streaks from the coping, a bleached band, tide staining and algae
    float along = (hW.x + hW.z * 0.7);
    vec3 w1 = textureGrad(hAlbT, vec3(vec2(along / 9.0, hW.y / 14.0), H_MASK), vec2(f / 9.0, 0.0), vec2(0.0, f / 14.0)).rgb;
    float w2 = textureGrad(hAlbT, vec3(vec2(along / 23.0 + 0.3, hW.y / 20.0), H_MASK), vec2(f / 23.0, 0.0), vec2(0.0, f / 20.0)).b;
    float st = clamp((w1.b - 0.5) * 1.6 + (w2 - 0.5) * 1.8, -0.6, 0.8);
    float h0 = hW.y - hWater, h = h0 + (mac.g - 0.5) * 0.6 + st * 0.7;
    hAlb = mix(hAlb, vec3(dot(hAlb, vec3(0.33))) * vec3(1.08, 1.0, 0.88), 0.5) * (id == 21 ? 1.0 : 1.2);
    float runoff = clamp(st * 1.4, 0.0, 1.0) * (0.45 + 0.55 * smoothstep(0.8, 2.6, h0));
    hAlb *= 1.0 - runoff * 0.55;
    // broad damp stains and paler leached patches
    hAlb *= 0.82 + 0.36 * smoothstep(0.3, 0.7, w1.r * 0.6 + mac.g * 0.4);
    hAlb *= 1.0 + 0.18 * smoothstep(0.9, 1.3, h) * (1.0 - smoothstep(1.5, 2.1, h));
    float band = 1.0 - (id == 30 ? smoothstep(0.6, 0.9, h) : smoothstep(0.95, 1.3, h));
    // crisp tide mark
    hAlb *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.08, abs(h0 + (mac.g - 0.5) * 0.2 - (id == 30 ? 0.95 : 1.35))));
    hAlb = mix(hAlb, hAlb * vec3(0.5, 0.49, 0.43), band * 0.9);
    hAlb = mix(hAlb, vec3(0.045, 0.052, 0.025) * (0.6 + mac.g), (1.0 - smoothstep(0.2, 0.7, h)) * 0.85);
    hAlb *= 0.88 + 0.12 * (1.0 - smoothstep(2.6, 3.2, h0 + st * 0.3));
    hR = mix(hR, 0.4, 1.0 - smoothstep(0.1, 0.6, h));
    if (hX.y > 1.5) {
      // wash falling from the strip light under the coping
      float below = max(3.1 - h0, 0.0);
      hLight += (1.1 * exp(-below / 0.35) + 0.3 * exp(-below / 1.6)) * (0.8 + 0.4 * mac.r);
    }
  }
  hAlb *= hCol.rgb;
  hAlb = mix(hAlb, hAlb * 0.7, site.a); hR = mix(hR, 0.35, site.a * 0.8);
  if (up) hPor *= 0.5;
}
hR = clamp(hR, 0.05, 1.0);
float hOcc = clamp(hCol.a * hAO * hSiteAO, 0.0, 1.0);
diffuseColor.rgb = hAlb * mix(1.0, hOcc, 0.35);
#if !defined(SR_LIT) || defined(SR_NO_SURFACE)
diffuseColor.rgb *= 1.0 - hWetU * (0.2 + 0.35 * hPor);
hR = mix(hR, mix(0.25, 0.6, hPor), hWetU);
#endif
`;
const FRAG_NRM = /* glsl */`
{
  float det = hDx.x * hDy.y - hDy.x * hDx.y;
  if (abs(det) > 1e-12) {
    vec3 T = (hWx * hDy.y - hWy * hDx.y) / det, B = (hWy * hDx.x - hWx * hDy.x) / det;
    vec3 off = normalize(T + 1e-9) * hN.x + normalize(B + 1e-9) * hN.y;
    float l = length(off); if (l > 0.8) off *= 0.8 / l;
    normal = normalize(normal + (viewMatrix * vec4(off, 0.0)).xyz);
  }
}
`;
const FRAG_EMIT = /* glsl */`
{
  roughnessFactor = mix(roughnessFactor, max(0.42, roughnessFactor - 0.12 * hGloss), hNight);
  vec3 own = vec3(1.0, 0.72, 0.45) * hLight * hNight * 0.9;
  totalEmissiveRadiance += hEmit;
#ifdef SR_LIT
  srPorosity = hPor; srSurfaceHeight = hH; srPuddleMask = abs(hWn.y) < 0.6 ? 0.0 : 1.0 - step(0.85, hPor);
  srLocalIrradiance = own;
  #ifdef SR_BAKE_API
  srAO = hOcc;
  #endif
#else
  totalEmissiveRadiance += hAlb * own * 0.32;
#endif
}
`;
const FRAG_AO = /* glsl */`
#ifndef SR_BAKE_API
reflectedLight.indirectDiffuse *= hOcc; reflectedLight.indirectSpecular *= hOcc;
#endif
`;

const enc = (c: number) => Math.round(255 * Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
function flatArray(fill: (i: number) => number[], srgb: boolean) {
  const d = new Uint8Array((N + 1) * 4);
  for (let i = 0; i <= N; i++) d.set(fill(i), i * 4);
  const t = new THREE.DataArrayTexture(d, 1, 1, N + 1);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}

async function loadScans(renderer: THREE.WebGLRenderer, low: boolean) {
  let loader: KTX2Loader | null = null;
  try {
    const bufs = await Promise.all(HERO_ASSETS.map((a) => guardedRead(a, () => assetIO.read(a))));
    for (const b of bufs) {
      const v = new DataView(b);
      if (b.byteLength < 64 || v.getUint8(1) !== 0x4b || v.getUint32(32, true) !== N + 1) return null;
    }
    const L = (loader = new KTX2Loader().detectSupport(renderer));
    const tex = await Promise.all(bufs.map((b) => new Promise<THREE.CompressedArrayTexture>((ok, no) => L.parse(b, (t) => ok(t as THREE.CompressedArrayTexture), no))));
    for (const t of tex) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(low ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
    }
    tex[0].colorSpace = THREE.SRGBColorSpace; tex[1].colorSpace = THREE.NoColorSpace;
    return tex;
  } catch {
    return null;
  } finally {
    loader?.dispose();
  }
}

/** One linear KTX2 array, or null when it is missing or stale. */
export async function loadArray(renderer: THREE.WebGLRenderer, path: string, layers: number, low: boolean) {
  let loader: KTX2Loader | null = null;
  try {
    const b = await guardedRead(path, () => assetIO.read(path)), v = new DataView(b);
    if (b.byteLength < 64 || v.getUint8(1) !== 0x4b || v.getUint32(32, true) !== layers) return null;
    const L = (loader = new KTX2Loader().detectSupport(renderer));
    const t = await new Promise<THREE.CompressedArrayTexture>((ok, no) => L.parse(b, (x) => ok(x as THREE.CompressedArrayTexture), no));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(low ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
    return t;
  } catch {
    return null;
  } finally {
    loader?.dispose();
  }
}

export class HeroMaterial {
  readonly channel: ChannelMaterial;
  readonly ready: Promise<void>;
  private site: THREE.DataTexture;

  constructor(host: LayerHost) {
    const d = new Uint8Array(SITE_W * SITE_H * 4);
    for (let i = 0; i < d.length; i += 4) d[i] = 255;
    this.site = new THREE.DataTexture(d, SITE_W, SITE_H, THREE.RGBAFormat);
    this.site.magFilter = this.site.minFilter = THREE.LinearFilter; this.site.needsUpdate = true;
    const sh0 = host.shared;
    const u: Record<string, THREE.IUniform> = {
      hAlbT: { value: flatArray((i) => (i < N ? [...LAYERS[i].albedo.map(enc), 255] : [188, 188, 188, 255]), true) },
      hDatT: { value: flatArray((i) => (i < N ? [128, 128, Math.round(LAYERS[i].rough * 255), 255] : [128, 128, 0, 255]), false) },
      hSite: { value: this.site },
      hNightU: sh0.uniforms.rdNight, hWetU: sh0.uniforms.rdWet, hTimeU: sh0.uniforms.rdTime,
      hWater: { value: host.city.data.waterY },
    };
    this.ready = host.renderer ? loadScans(host.renderer, host.quality === 'low').then((t) => { if (t) { u.hAlbT.value = t[0]; u.hDatT.value = t[1]; } }) : Promise.resolve();
    const patch = (sh: THREE.WebGLProgramParametersWithUniforms) => {
      if (sh.fragmentShader.includes('hAlbT')) return;
      Object.assign(sh.uniforms, u);
      if (sh0.hostWet?.()) sh.uniforms.hWetU = { value: 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <roughnessmap_fragment>', FRAG_SURF + '\n#include <roughnessmap_fragment>\nroughnessFactor = hR;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = hM;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NRM)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMIT)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO);
    };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    m.name = 'roads-ground-hero';
    m.userData.pbr = 'own';
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => 'roads-ground-hero-1';
    const adopted = sh0.adopt(m, { wettable: 1 });
    const after = adopted.onBeforeCompile;
    if (after !== patch) {
      const key = adopted.customProgramCacheKey.bind(adopted);
      adopted.onBeforeCompile = (sh, r) => { after.call(adopted, sh, r); patch(sh); };
      adopted.customProgramCacheKey = () => key() + '|roads-ground-hero-1';
    }
    adopted.userData.pbr = 'own';
    this.channel = { material: adopted, castShadow: false, receiveShadow: true };
  }

  setSite(data: Uint8Array) { (this.site.image.data as Uint8Array).set(data); this.site.needsUpdate = true; }
}
