// Surfaces and the shader extension: planted skin, porous far canopy and the evening light show.
// Everything renders through one double-sided extension of the kit material.
// Data channels: params[0] = role, params[1] = share of atlas colour kept on the backing (or 1 on concrete), vLmInfo.y = light weight at the vertex,
// vLmInfo.z = tree index + 0.98 * progress along the part (0 foot .. 1 tip).

import * as THREE from 'three';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { foliageAtlas } from './atlas';
import { apronR, DISCS, ringR } from './beds';
import { SHAPES } from './shape';
import { ORIGIN, SITES } from './sites';
import { FIT_CODE, FIT_LIT, FIT_PARS, fitUniforms } from './supertrees-fit';
import { RB_CODE, RB_LIT, RB_PARS, RB_VERT, rbUniforms } from './supertrees-rebuild-look';

export const ROLE = { plain: 0, skin: 1, leaf: 2, core: 3, rib: 4, branch: 5, strip: 6, shell: 7, rail: 8, spark: 9, top: 10, card: 11, branchFar: 12, paving: 13, stone: 14, glass: 15, walk: 16, art: 17, mesh: 18 } as const;
type Role = keyof typeof ROLE;

/** Lamps are marked by a uv offset: u = LAMP_UV + 10 * seed + corner, v = 100 * radius + corner. */
export const LAMP_UV = 5000;

const VERT = /* glsl */`
if (lmUv.x > 4900.0) {
  vec2 c = vec2(mod(lmUv.x + 5.0, 10.0) - 5.0, mod(lmUv.y + 5.0, 10.0) - 5.0);
  vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float d = distance(wp, cameraPosition);
  // Small up close, never thinner than about a pixel far away.
  float r = uLmNight < 0.05 ? 0.0 : clamp(d * 0.0021, 0.045, floor((lmUv.y + 5.0) / 10.0) * 0.1 * 1.3);
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  transformed += (rt * c.x + up * c.y) * r;
}
`;

/** Overall strength of the show. */
const GAIN = '0.55';

/** x: 0..1 share of the livelier grove show that the authored grove stretch turns on. */
const groveShow = { value: new THREE.Vector4() };

const PARS = /* glsl */`
uniform vec4 uStTree[18]; // world x, z, height, foot radius
uniform sampler2D uStLeaf;
uniform vec4 uStRing[12]; // world x, z, kerb radius, ring radius
uniform vec3 uStDisc[${DISCS.length}];
uniform vec4 uStGrove;

vec3 stPal(float i) {
  i = mod(i, 6.0);
  if (i < 0.5) return vec3(0.36, 0.16, 1.00);
  if (i < 1.5) return vec3(0.14, 0.52, 1.00);
  if (i < 2.5) return vec3(1.00, 0.16, 0.50);
  if (i < 3.5) return vec3(0.14, 0.78, 0.56);
  if (i < 4.5) return vec3(1.00, 0.42, 0.14);
  return vec3(0.18, 0.24, 1.00);
}
// Scenes 0-1 are unified, scenes 2-3 mix colours per tree.
float stMix(float k, float id) { return mod(k, 4.0) > 1.5 ? mod(id, 3.0) : 0.0; }
vec3 stSecond(float k, float id) { return stPal(k + (mod(k, 2.0) < 0.5 ? 1.0 : 2.0) + stMix(k, id) * 2.0); }

// One scene every 14 s with a 3 s crossfade.
void stShow(float id, float t, out vec3 a, out vec3 b, out float scene) {
  float T = t / 14.0;
  float k = floor(T), f = smoothstep(0.78, 1.0, fract(T));
  a = mix(stPal(k + stMix(k, id)), stPal(k + 1.0 + stMix(k + 1.0, id)), f);
  b = mix(stSecond(k, id), stSecond(k + 1.0, id), f);
  a = mix(a, uLmShow.rgb, uLmShow.a); b = mix(b, uLmShow.rgb, uLmShow.a);
  scene = mod(k, 4.0);
}

// Travelling wave 0..1: a bright crest with a long tail.
float stWave(float x) { float f = fract(x); return smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.12, 0.6, f)); }

float stMatte = 0.0;
float stBounce = 0.0;
vec3 stThrough = vec3(0.0);
const vec3 ST_LUM = vec3(0.3, 0.59, 0.11);
// Tiled sample of the leaf mat in the last atlas tile.
vec3 stMat(vec2 q, float px) {
  vec2 f = fract(q);
  return textureLod(uStLeaf, vec2(0.75) + (0.004 + f * 0.992) * 0.25, clamp(log2(px * 512.0), 0.0, 6.0)).rgb;
}
// Small scattered lamps drawn in the shader. Returns coverage; h is the lamp's hash.
float stDots(vec2 g, float cell, float px, float share, out float h) {
  vec2 gi = floor(g); h = lmH(gi);
  float d = length(fract(g) - 0.2 - 0.6 * vec2(h, fract(h * 7.31)));
  float r = max(0.07, px / cell * 0.8);
  return (1.0 - smoothstep(r * 0.4, r, d)) * step(1.0 - share, fract(h * 3.17)) * min(1.0, 0.012 / (r * r));
}

// Irregular paving cells. Returns (distance to the joint, cell hash).
vec2 stFlags(vec2 p) {
  vec2 i = floor(p), f = fract(p), best = vec2(0.0), bo = vec2(0.0);
  float d1 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); float h = lmH(i + g);
    vec2 o = g + 0.15 + 0.7 * vec2(h, fract(h * 13.7)) - f; float d = dot(o, o);
    if (d < d1) { d1 = d; bo = o; best = g; }
  }
  float e = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = best + vec2(float(x), float(y)); float h = lmH(i + g);
    vec2 o = g + 0.15 + 0.7 * vec2(h, fract(h * 13.7)) - f;
    if (dot(o - bo, o - bo) > 1e-4) e = min(e, dot(0.5 * (o + bo), normalize(o - bo)));
  }
  return vec2(e, lmH(i + best + 7.1));
}
// Light from a fitting: the hottest part bleeds toward white, as on a camera sensor.
vec3 stHot(vec3 c, float k) { return mix(c, vec3(1.0, 0.97, 0.95), 0.2 * smoothstep(0.8, 1.8, k)) * k; }

vec3 stLamp(float h, vec3 B) {
  return h < 0.3 ? vec3(1.0, 0.2, 0.55) : h < 0.55 ? vec3(0.25, 0.5, 1.0) : h < 0.7 ? vec3(1.0, 0.72, 0.42) : mix(B, vec3(1.0), 0.15);
}
`;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
${RB_CODE} else if (role == 0) {
  // Painted and galvanised fittings: uneven sheen and a little dust on upward faces.
  float g = lmN(vLmWorld.xz * 2.3 + vLmWorld.y * 1.7);
  roughnessFactor = clamp(roughnessFactor + (g - 0.5) * 0.25, 0.4, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.17), 0.12 * smoothstep(0.6, 0.95, lmWorldN.y) * g);
} else if (role == 17) {
  // Signage and screens drawn in the atlas, softly lit after dark.
  vec4 tx = texture2D(uStLeaf, vLmUv);
  if (tx.a < 0.4) discard;
  diffuseColor.rgb = tx.rgb;
  totalEmissiveRadiance += tx.rgb * 0.3 * uLmNight * uLmGlow * vLmInfo.y;
  stMatte = 0.5;
} else if (role == 18) {
  // Fine wire mesh in the balustrade, fading out with distance.
  vec2 g = vec2(vLmUv.x + vLmUv.y, vLmUv.x - vLmUv.y) / 0.06;
  vec2 fw = fwidth(g);
  vec2 d = abs(fract(g) - 0.5);
  float w = 0.025 + max(fw.x, fw.y) * 0.25;
  float dith = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
  float cov = mix(step(0.5 - w, max(d.x, d.y)), 0.04, smoothstep(0.1, 0.35, max(fw.x, fw.y)));
  if (cov < mix(0.5, dith, 0.9)) discard;
} else if (role == 15) {
  // Glass: each pane differs slightly, with faint smudges and a duller lower edge.
  float sm = lmN(vLmUv * vec2(1.7, 1.1)) * 0.6 + lmN(vLmUv * 6.0) * 0.4;
  float low = 1.0 - smoothstep(0.0, 0.3, lmF.y);
  roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor + (lmR - 0.5) * 0.08 + 0.12 * smoothstep(0.5, 0.85, sm) + 0.1 * low, 0.08, 0.5), lmGlass);
  totalEmissiveRadiance *= 0.7 + 0.5 * lmR;
} else {
  float id = floor(vLmInfo.z + 0.005);
  float pr = clamp((vLmInfo.z - id) / 0.98, 0.0, 1.0);
  vec4 tree = uStTree[int(clamp(id, 0.0, 17.0))];
  vec2 rel = vLmWorld.xz - tree.xy;
  float yLoc = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
  float hy = yLoc / tree.z;
  float px = length(fwidth(vLmWorld));
  float leafK = 1.0;
  float dirt = 0.0;
  bool leafy = role == 1 || role == 2 || role == 11;

  if (role == 1) {
    // Backing of the vertical garden: a mat of leaves with drifts of other species.
    vec2 q = vLmUv + id * 11.3;
    float drift = lmN(vec2(q.x * 0.7, q.y * 0.14)) * 0.7 + lmN(q * 1.1) * 0.3;
    float midK = 1.0 - smoothstep(0.1, 0.45, px);
    float clump = lmN(q * vec2(1.7, 1.4) + 3.1);
    vec3 sp = mix(vLmColor.rgb, t2.rgb, smoothstep(0.5, 0.7, drift) * 0.85);
    float cover = smoothstep(0.25, 0.65, clump);
    float k = mix(1.6, 0.9 + 0.5 * cover, midK);
    vec3 c = sp;
    float fine = 0.5;
    if (px < 0.15) {
      // Two scales of the mat, blended by noise to hide the repeat.
      vec3 tx = mix(stMat(q * 0.55, px * 0.55), stMat(q.yx * 0.37 + 0.3, px * 0.37), smoothstep(0.4, 0.6, clump) * 0.6);
      float near = 1.0 - smoothstep(0.05, 0.15, px);
      float l = dot(tx, ST_LUM) / 0.07;
      fine = mix(0.5, clamp(l * 0.5, 0.0, 1.0), near);
      c = mix(sp, mix(sp * l, tx * 2.2, lmU0.y), near);
    }
    diffuseColor.rgb = c * k;
    normal = normalize(normal + (lmTg * (clump - 0.5) + lmBt * (fine - 0.5)) * 0.6 * midK);
    leafK = mix(0.8, 0.35 + cover * (0.3 + fine), midK);
    stMatte = 1.0;
  } else if (leafy) {
    // Foliage is lit as a volume around the trunk, whichever side of a leaf is seen.
    vec3 outW = normalize(vec3(rel.x, 0.0, rel.y) + 1e-4);
    vec3 nW = gl_FrontFacing ? lmWorldN : -lmWorldN;
    if (dot(nW, outW) < 0.0) nW = -nW;
    nW = normalize(mix(nW, normalize(outW + vec3(0.0, 0.6, 0.0)), 0.6));
    normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
    if (role == 11) {
      vec4 tx = texture2D(uStLeaf, vLmUv);
      float lod = max(0.0, log2(lmMetre * 2048.0));
      if (tx.a < 0.45 / (1.0 + lod * 0.3)) discard;
      vec3 c = tx.rgb * vLmColor.rgb * 4.4;
      float l = dot(c, ST_LUM);
      diffuseColor.rgb = mix(vec3(l), c, 0.9);
      normal = normalize(normal + lmBt * (clamp(l * 8.0, 0.0, 1.5) - 0.6) * 0.5);
      leafK = 0.35 + clamp(l * 5.5, 0.0, 1.3);
      stMatte = 1.0;
#if LM_TIER >= 2
      // Relief from the leaf shading and a waxy sheen on the brighter leaves.
      vec2 o = vec2(1.5 / 2048.0, 0.0);
      float lx = dot(texture2D(uStLeaf, vLmUv + o.xy).rgb, ST_LUM), ly = dot(texture2D(uStLeaf, vLmUv + o.yx).rgb, ST_LUM), l0 = dot(tx.rgb, ST_LUM);
      normal = normalize(normal - (lmTg * (lx - l0) + lmBt * (ly - l0)) * 14.0 * (1.0 - smoothstep(1.0, 3.0, lod)));
      roughnessFactor = mix(0.9, 0.68, smoothstep(0.04, 0.14, l0));
      stMatte = 0.9;
#endif
#if LM_TIER >= 3 && defined(SR_BAKE_API) && defined(SR_LIT)
      // Daylight passing through backlit leaves.
      vec3 V = normalize(vLmWorld - cameraPosition);
      float back = pow(max(dot(V, srSunDir), 0.0), 4.0) * (1.0 - uLmNight) * smoothstep(0.0, 0.5, dot(outW, srSunDir) + 0.3);
      stThrough = diffuseColor.rgb * vec3(1.05, 1.15, 0.8) * back * 0.35;
#endif
    } else {
      // Channelled leaf with a pale midrib.
      float rib = 1.0 - smoothstep(0.0, 0.12, abs(vLmUv.x - 0.5));
      diffuseColor.rgb = vLmColor.rgb * (0.65 + 0.4 * vLmUv.y) + rib * 0.008;
      stMatte = 0.85;
      leafK = 0.6 + 0.6 * vLmUv.y;
#if LM_TIER >= 2
      float vein = sin(vLmUv.x * 60.0) * (1.0 - smoothstep(0.002, 0.006, px));
      diffuseColor.rgb *= 1.0 + 0.12 * vein;
      roughnessFactor = 0.7;
#endif
    }
  } else if (role == 5 || role == 12) {
    // Painted steel. Strips keep the shell normal on both faces so the underside stays in shade.
    vec3 nW = gl_FrontFacing ? lmWorldN : -lmWorldN;
    normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
    // Sun-faded toward the rim; fine scuffing along each member.
    float wear = lmN(vec2(vLmUv.x * 1.3 + vLmInfo.y * 40.0, vLmUv.y * 8.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, ST_LUM)) * 1.25, 0.15 * pr) * (0.92 + 0.16 * wear);
    roughnessFactor = clamp(roughnessFactor + (wear - 0.5) * 0.25, 0.5, 0.95);
    stMatte = 0.7;
    stBounce = 1.2;
#if LM_TIER >= 2
    if (px < 0.03) {
      // Weld collars and faint scuffs along each member.
      float joint = 1.0 - smoothstep(0.01, 0.03, abs(fract(vLmUv.x / 2.3 + vLmInfo.y) - 0.5));
      float scuff = smoothstep(0.7, 0.85, lmN(vLmUv * vec2(6.0, 30.0) + id));
      diffuseColor.rgb *= (1.0 - 0.25 * joint) * (1.0 + 0.12 * scuff);
      roughnessFactor = mix(roughnessFactor, 0.6, scuff * 0.6);
    }
#endif
  } else if (role == 3 || role == 4) {
    // Rain streaks running down from the rim of the core and along its ribs.
    float an = atan(rel.y, rel.x) * tree.w;
    float streak = lmN(vec2(an * 4.0 + id, yLoc * 0.2)) * 0.6 + lmN(vec2(an * 13.0, yLoc * 0.6)) * 0.4;
    float sk = 1.0 - smoothstep(0.15, 0.6, px);
    dirt = smoothstep(0.5, 0.85, streak) * sk;
    if (lmU0.y > 0.5) {
      // Concrete: splash-back at the foot and run-off below ledges.
      float footD = 1.0 - smoothstep(0.0, 0.7 + 0.4 * streak, yLoc);
      dirt = max(dirt * 0.6, footD);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.7, 0.66), dirt);
    } else {
      float run = role == 3 ? smoothstep(0.3, 1.0, pr) : 0.6;
      diffuseColor.rgb *= 1.0 - 0.2 * dirt * run;
      dirt *= run;
    }
    roughnessFactor = clamp(roughnessFactor + (streak - 0.5) * 0.2, 0.5, 1.0);
    stMatte = 0.5;
    stBounce = role == 3 ? 4.0 : 2.0;
#if LM_TIER >= 2
    if (role == 3 && lmU0.y < 0.5) {
      // Panel seams on the core.
      vec2 g = vec2(an / 1.2, yLoc / 1.8), fw = max(fwidth(g), 1e-4);
      vec2 s = abs(fract(g) - 0.5);
      float seam = max(smoothstep(0.49 - fw.x, 0.5, s.x), smoothstep(0.493 - fw.y, 0.5, s.y)) * (1.0 - smoothstep(0.05, 0.2, max(fw.x, fw.y)));
      diffuseColor.rgb *= (1.0 - 0.35 * seam) * (0.95 + 0.1 * lmH(floor(g)));
    }
#endif
  } else if (role == 9) {
    // Round lamps.
    if (length(mod(vLmUv + 5.0, 10.0) - 5.0) > 1.0) discard;
    diffuseColor.rgb = vec3(0.0);
  } else if (role == 13) {
    // Grove plaza: dark asphalt, and around each trunk a dark band inside a ring of pale cells with wide joints.
    float grain = dot(diffuseColor.rgb, ST_LUM) / 0.42;
    vec3 asphalt = vec3(0.075, 0.077, 0.08) * (0.85 + 0.3 * lmN(vLmWorld.xz * 0.15)) * (0.6 + 0.4 * grain);
    vec3 col = asphalt;
    float rough = 0.92;
    if (id < 11.5) {
      if (vLmUv.x > 0.0) discard;
      float best = 1e3; vec4 ring = uStRing[0];
      for (int i = 0; i < 12; i++) { float q = length(vLmWorld.xz - uStRing[i].xy) - uStRing[i].w; if (q < best) { best = q; ring = uStRing[i]; } }
      float r = best + ring.w, inner = ring.z + 0.6 + 0.07 * ring.w;
      float aa = max(px, 0.01);
      float inRing = (1.0 - smoothstep(-aa, aa, best)) * smoothstep(-aa, aa, r - inner);
      if (inRing > 0.0) {
        float far = smoothstep(0.15, 0.6, px);
        vec3 pale = diffuseColor.rgb;
        vec3 cells = mix(pale, t2.rgb, 0.25);
        if (far < 1.0) {
          // Cells follow the curve of the ring in whole courses.
          vec2 q = vLmWorld.xz - ring.xy;
          float rows = max(3.0, floor((ring.w - inner) / 1.35 + 0.5)), cs = (ring.w - inner) / rows;
          float n = floor(6.2832 * (inner + ring.w) * 0.5 / cs);
          vec2 fl = stFlags(vec2(atan(q.y, q.x) / 6.2832 * n, (r - inner) / cs) + ring.x);
          float jw = 0.04 + px * 0.3;
          float joint = max(1.0 - smoothstep(jw, jw + px * 0.7, fl.x), 1.0 - smoothstep(0.15, 0.15 + px, min(-best, r - inner)));
          vec3 stone = pale * (0.9 + 0.16 * fl.y) * mix(vec3(1.0), vec3(1.05, 1.0, 0.92), fract(fl.y * 7.0));
          cells = mix(mix(stone, t2.rgb, joint), cells, far);
          lmAO *= 1.0 - 0.1 * joint * (1.0 - far);
        }
        col = mix(col, cells, inRing);
        rough = mix(rough, 0.85, inRing);
      }
      for (int i = 0; i < ${DISCS.length}; i++) {
        float q = length(vLmWorld.xz - uStDisc[i].xy) - uStDisc[i].z;
        col = mix(col, diffuseColor.rgb * 0.95, 1.0 - smoothstep(-aa, aa, q));
      }
      lmAO *= mix(0.6, 1.0, smoothstep(0.0, 1.0, r - ring.z));
    } else {
      // Silver Garden: dark paving with one ochre band.
      float r = length(rel) - tree.w - 1.6;
      col = mix(asphalt, vec3(0.2, 0.16, 0.1) * (0.6 + 0.4 * grain), (1.0 - smoothstep(0.35, 0.35 + px, abs(r - 2.4))));
      lmAO *= mix(0.6, 1.0, smoothstep(0.0, 1.0, r));
    }
    diffuseColor.rgb = col;
    roughnessFactor = rough;
    stMatte = 0.6;
  } else if (role == 14) {
    // Stone kerbs: jointed blocks, dirt at the foot, a little soil on top.
    float u = vLmUv.x / 1.1, jw = max(fwidth(u), 0.004);
    float joint = (1.0 - smoothstep(0.008, 0.008 + jw * 1.5, 0.5 - abs(fract(u) - 0.5))) * (1.0 - smoothstep(0.05, 0.2, jw));
    float g = lmN(vLmWorld.xz * 3.0 + yLoc);
    diffuseColor.rgb *= (0.93 + 0.14 * lmH(vec2(floor(u), id))) * (1.0 - 0.3 * joint);
    diffuseColor.rgb *= mix(vec3(0.75, 0.73, 0.68), vec3(1.0), smoothstep(0.0, 0.25 + 0.1 * g, yLoc));
    roughnessFactor = clamp(roughnessFactor + (g - 0.5) * 0.15, 0.6, 1.0);
    stMatte = 0.6;
  } else if (role == 16) {
    // Skyway deck: smooth dark surfacing in panels, worn paler down the middle.
    float c = abs(vLmUv.y - 1.2) / 1.2;
    float g = lmN(vec2(vLmUv.x * 0.8, vLmUv.y * 4.0));
    float walk = 1.0 - smoothstep(0.2, 0.7, c + (g - 0.5) * 0.2);
    float seam = (1.0 - smoothstep(0.01, 0.01 + px, abs(fract(vLmUv.x / 2.4) - 0.5) * 2.4)) * (1.0 - smoothstep(0.03, 0.1, px));
    diffuseColor.rgb *= (1.0 + 0.12 * walk) * (1.0 - 0.2 * smoothstep(0.8, 1.0, c)) * (1.0 - 0.3 * seam) * (0.95 + 0.1 * g);
    roughnessFactor = clamp(roughnessFactor - 0.15 * walk + (g - 0.5) * 0.15, 0.45, 1.0);
    stMatte = 0.5;
  } else if (role == 8) {
    // Handrail: handled top is smoother; each baluster differs slightly.
    float g = lmN(vLmWorld.xz * 1.3 + vLmWorld.y);
    float top = smoothstep(0.7, 0.95, lmWorldN.y);
    diffuseColor.rgb *= 0.93 + 0.14 * g;
    roughnessFactor = clamp(roughnessFactor - 0.15 * top + (g - 0.5) * 0.2, 0.4, 1.0);
    stMatte = 0.6;
    stBounce = 3.0;
  } else if (role == 10) {
    // Dust settles unevenly on dishes and panels.
    float g = lmN(vLmWorld.xz * 0.7);
    roughnessFactor = clamp(roughnessFactor + (g - 0.4) * 0.2 + (lmR - 0.5) * 0.08, 0.2, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.24, 0.22), 0.1 * g);
  } else if (role == 7) {
    // Far canopy: lattice coverage on a continuous shell. uv = (turns, flare t).
    float v = vLmUv.y, u = vLmUv.x * 32.0;
    float a1 = abs(fract(u + v * 3.0) - 0.5), a2 = abs(fract(u - v * 3.0 + 0.3) - 0.5);
    float a3 = abs(fract(u * 2.0 + v * 7.0) - 0.5) + (1.0 - smoothstep(0.4, 0.6, v));
    float pw = max(fwidth(u), 0.02);
    float thick = mix(0.36, 0.11, v);
    float bar = 1.0 - smoothstep(thick, thick + pw, min(min(a1, a2), a3));
    float cov = clamp(thick * 2.8, 0.0, 1.0);
    float res = 1.0 - smoothstep(0.25, 0.7, pw);
    float dith = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
    if (v > 1.0 - 0.2 * abs(fract(u * 2.0) - 0.5)) discard;
    if (mix(cov, bar, res) < mix(dith, 0.5, res)) discard;
  }

${FIT_CODE}
  if (uLmNight > 0.002 && sfK < 1.0 && role != 13 && role != 14 && role != 16) {
    vec3 A, B; float sc;
    stShow(id, uLmTime, A, B, sc);
    float w = vLmInfo.y, tt = uLmTime;
    float ang = atan(rel.y, rel.x);
    float dist = length(tree.xy - vec2(${ORIGIN[0].toFixed(1)}, ${ORIGIN[2].toFixed(1)}));
    // A pulse crosses the grove; each tree also carries a climbing wave.
    float pulse = stWave(tt * 0.35 - dist * 0.012);
    float climb = stWave(tt * 0.45 - hy * 1.3 - id * 0.37);
    float E = 0.55 + 0.6 * pulse;
    vec3 e = vec3(0.0);
    float gv = id < 11.5 ? uStGrove.x : 0.0;
    if (leafy) {
      // Uplight cones carry up the trunk, catching separate clumps with dark gaps between them.
      float nL = tree.w > 4.0 ? 8.0 : 5.0;
      float cone = pow(0.5 + 0.5 * cos((-ang - 0.3) * nL), 2.0);
      vec2 sq = vec2(cos(ang), sin(ang)) * (tree.w + 1.0) + id * 3.7;
      float streak = lmN(vec2(sq.x * 1.1 + sq.y * 0.7, yLoc * 0.22));
      float tuft = lmN(sq * 1.3 + vec2(yLoc * 1.1, -yLoc * 0.8));
      float foot = exp(-max(yLoc, 0.0) / 5.0) * (0.3 + cone);
      float body = (0.45 + 0.55 * cone) * (0.15 + 1.6 * smoothstep(0.35, 0.7, streak)) * (0.15 + 1.8 * smoothstep(0.38, 0.75, tuft));
      // Livelier show: each uplight throws a beam that narrows with height, and the gaps between beams stay dark.
      float beamUp = pow(0.5 + 0.5 * cos((-ang - 0.3) * nL), 1.5 + yLoc * 0.12);
      float lit = (0.05 + 1.4 * beamUp) * (0.08 + 1.9 * smoothstep(0.45, 0.75, tuft * 0.6 + streak * 0.4)) * mix(1.5, 0.7, smoothstep(2.0, 18.0, yLoc));
      body = mix(body, lit, gv * 0.8);
      float neck = smoothstep(0.55, 1.0, pr);
      // Trunks take warm white light from their own fittings, tinted by the show; Silver Garden is washed in colour.
      vec3 warm = vec3(1.0, 0.82, 0.62);
      // From afar the show colour carries more of the trunk.
      float tint = mix(mix(0.3, 0.65, smoothstep(0.05, 0.25, px)), 0.75, gv * smoothstep(1.0, 6.0, yLoc + 2.0));
      // In the livelier show neighbouring trunks alternate between the scene's two colours.
      vec3 washC = mix(B, A, gv * step(0.5, mod(id, 2.0)) * 0.8);
      vec3 C = id > 14.5 ? mix(A, B, 0.15) : mix(mix(warm, washC, tint), A, neck * 0.6);
      float alb = 0.2 + 2.4 * dot(diffuseColor.rgb, vec3(0.33));
      // Leaves keep a little of their own colour under the floodlight.
      vec3 hue = diffuseColor.rgb / max(dot(diffuseColor.rgb, ST_LUM), 0.01);
      C *= mix(vec3(1.0), clamp(hue, 0.5, 1.6), id > 14.5 ? 0.15 : mix(0.45, 0.12, gv));
      // Up close the wash stays dimmer so single leaves keep their shape.
      float nearK = mix(0.55, 1.1, smoothstep(0.008, 0.08, px));
      float wash = id > 14.5 ? 5.0 + 9.0 * exp(-max(yLoc, 0.0) / 7.0) : mix(1.15, 1.6, gv);
      e = C * (0.16 * foot + 0.13 * body + 0.08 * climb * body + 0.05 * neck) * wash * leafK * alb * E * w * nearK;
      if (role == 1 && px > 0.1) {
        float h;
        float dotC = stDots(vec2(ang * tree.w / 1.6, yLoc / 1.6) + id, 1.6, px, 0.5, h);
        e += stLamp(fract(h * 5.0), B) * dotC * (1.5 + 3.0 * climb) * (1.0 - smoothstep(0.6, 1.2, px));
      }
    } else if (role == 3) {
      // The head is the brightest part, lit from a ring of fittings whose beams fall off between them.
      // The cone glows in a pale tint of the show colour.
      vec3 C = id > 14.5 ? mix(A, vec3(1.0), 0.08) : mix(A, vec3(1.0), (0.65 + 0.25 * pr) * (1.0 - 0.5 * smoothstep(0.08, 0.3, px)) * (1.0 - 0.6 * gv));
      float nF = tree.w > 4.0 ? 10.0 : 7.0;
      float beam = 0.5 + 0.5 * cos(ang * nF + id);
      float fl = mix(0.55 + 0.6 * beam * beam, 0.9 + 0.15 * beam, smoothstep(0.1, 0.8, pr)) * (0.9 + 0.1 * sin(ang * 3.0 + tt * 1.5));
      float k = (0.5 + 0.6 * pr + 0.35 * climb) * fl * (0.75 + 0.35 * E) * (1.0 - 0.25 * dirt) * (id > 14.5 ? 1.6 : 1.0);
      e = stHot(C + 0.02 * pr * pr, k) * w;
    } else if (role == 4) {
      e = A * (0.06 + 0.18 * pr + 0.15 * climb) * E * w;
    } else if (role == 5 || role == 7 || role == 12) {
      float inner = (1.0 - pr) * (1.0 - pr);
      float ring = stWave(tt * 0.5 - pr * 1.2 - id * 0.21);
      float sweep = pow(0.5 + 0.5 * cos(ang - tt * 1.4 + id), 4.0);
      float move = sc == 1.0 || sc == 3.0 ? sweep : ring;
      move *= step(0.01, pr);
      // Floodlight from the neck falls off outward; sectors between fittings stay dimmer.
      float sector = 0.7 + 0.5 * (0.5 + 0.5 * cos(ang * 6.0 + id * 2.0));
      e = (A * (0.13 + 0.16 * inner) * (1.0 - 0.3 * gv) * sector + mix(A, B, 0.35) * 0.22 * move) * (0.65 + 0.35 * E) * w * (role == 12 ? 0.85 : 1.0) * mix(0.7, 1.4, smoothstep(0.05, 0.3, px));
      // Columns inside the planting only catch the uplight.
      if (pr < 0.01) e = mix(vec3(1.0, 0.8, 0.7), A, 0.5) * (0.07 + 0.3 * exp(-max(yLoc, 0.0) / 5.0)) * E * w;
      if (gv > 0.0 && role == 5 && pr > 0.2) {
        // Extra coloured lamps along the limbs.
        float h;
        float lampC = stDots(vec2(ang * tree.z * 0.45 / 1.3, yLoc / 1.3 + pr * 9.0) + id, 1.3, px, 0.7, h);
        e += stLamp(fract(h * 5.0), B) * lampC * (2.5 + 4.0 * move) * gv * w * (1.0 - smoothstep(0.5, 1.2, px));
      }
      if (role != 5) {
        vec3 cellP = vLmWorld / 2.4;
        float hh = lmH(floor(cellP.xz) + floor(cellP.y) * 7.0);
        float spot = (1.0 - smoothstep(0.15, 0.45, length(fract(cellP) - 0.5))) * step(0.6, hh);
        e += mix(stLamp(fract(hh * 5.0), B) * spot * (3.0 + 5.0 * move), mix(B, vec3(1.0, 0.3, 0.7), 0.4) * 0.15, smoothstep(0.6, 1.6, px)) * step(0.25, pr);
      }
    } else if (role == 6) {
      // Separate fittings along the fascia.
      float fit = mix(0.6, 0.25 + 1.1 * pow(0.5 + 0.5 * cos(vLmUv.x * 3.927), 3.0), 1.0 - smoothstep(0.2, 0.8, px));
      e = mix(A, B, 0.6) * (0.25 + 0.7 * stWave(tt * 0.4 - pr * 4.0)) * w * fit;
    } else if (role == 8) {
      e = mix(vec3(1.0, 0.5, 0.15), B, 0.4) * (0.05 + 0.1 * stWave(tt * 0.4 - pr * 4.0)) * w;
    } else if (role == 9) {
      float hh = fract(floor((vLmUv.x + 5.0) / 10.0) * 0.618 + id * 0.37);
      float tw = smoothstep(0.3, 1.0, sin(tt * (1.3 + hh * 2.5) + hh * 40.0) * 0.5 + 0.5);
      float core = 1.0 - 0.6 * length(mod(vLmUv + 5.0, 10.0) - 5.0);
      float close = mix(0.7, 0.8, smoothstep(0.01, 0.08, px));
      // Trunk lamps (the smaller ones) are mostly warm white.
      bool onTrunk = vLmUv.y < 15.0;
      vec3 lc = onTrunk && hh < mix(0.65, 0.2, gv) && id < 14.5 ? mix(vec3(1.0, 0.85, 0.6), B, 0.2) : stLamp(fract(hh * 3.1), B);
      e = lc * (1.8 + 2.0 * tw + 2.5 * climb) * w * close * core;
    } else if (role == 10) {
      e = A * 0.04 * E * w;
    }
    totalEmissiveRadiance += e * ${GAIN} * uLmNight * uLmGlow;
  }
}
`;

let uber: THREE.Material | undefined;
function mat(): THREE.Material {
  uber ??= extendUber({
    // Only the lamps move, and they exist in LOD0 alone, so the mesh keeps its shadow proxy and bake.
    id: 'supertrees-3', pass: 'double', bounce: 0.25, pars: PARS + FIT_PARS + RB_PARS, code: CODE, vertex: VERT + RB_VERT, vertexStatic: true,
    lit: 'reflectedLight.directSpecular *= 1.0 - 0.8 * stMatte; reflectedLight.indirectSpecular *= 1.0 - 0.7 * stMatte; reflectedLight.indirectDiffuse *= 1.0 + (0.55 + 0.2 * stBounce) * stMatte * (1.0 - 0.7 * uLmNight); totalEmissiveRadiance += stThrough;' + FIT_LIT + RB_LIT,
    uniforms: {
      uStTree: { value: SITES.map((t) => new THREE.Vector4(t.x + ORIGIN[0], t.z + ORIGIN[2], t.h, SHAPES[t.h].foot)) },
      uStLeaf: foliageAtlas(),
      uStGrove: groveShow,
      ...fitUniforms,
      ...rbUniforms(),
      uStRing: { value: SITES.slice(0, 12).map((t) => new THREE.Vector4(t.x + ORIGIN[0], t.z + ORIGIN[2], ringR(t), apronR(t))) },
      uStDisc: { value: DISCS.map(([x, z, r]) => new THREE.Vector3(x + ORIGIN[0], z + ORIGIN[2], r)) },
    },
  });
  return uber;
}

/** The shared Supertree material. */
export const stMaterial = () => mat();

/** A surface on the shared Supertree material. */
export const sf = (role: Role, spec: SurfaceSpec, extra = 0): Surface => surface({ variation: 0.2, ...spec, params: [ROLE[role], extra], uber: mat() });
