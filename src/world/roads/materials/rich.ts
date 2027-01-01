// What the high and ultra tiers add to the shared roads shader in shader.ts.
// Each chunk is spliced into fragMain, so every tier keeps the same layout, tone and night response.
import { wearGlsl } from '../../../render/materials/wear/glsl';
import { GRAIN_METRES } from './macro';
import { Lay } from './scans';


export const richPars = (ultra: boolean) => /* glsl */ `
// The shared wear layer reads the masks this shader has already fetched.
vec4 rdMasks = vec4(0.5);
#define WEAR_HOST_MASKS(uv, fp) rdMasks
${ultra ? '' : '#define WEAR_LITE'}
${wearGlsl}
// Cell coordinates; size returns the size of the unit found.
// Negative shift: Orchard's mix of 0.3, 0.6 and 0.9 m lengths, joints offset in 150 mm steps.
vec2 rdCell(vec2 q, inout vec2 size, float shift) {
  if (shift >= 0.0) { vec2 g = q / size; g.x += shift * mod(floor(g.y), 2.0); return g; }
  float row = floor(q.y / size.y), rh = rdHash(vec2(mod(row, 512.0), 9.0));
  float x = q.x + floor(rh * 12.0) * 0.15, m0 = floor(x / 1.8), t = x - m0 * 1.8;
  float k = rdHash(vec2(mod(m0, 512.0), mod(row, 512.0)));
  vec3 len = k < 0.2 ? vec3(0.9, 0.9, 0.9) : k < 0.4 ? vec3(0.6, 0.6, 0.6) : k < 0.6 ? vec3(0.9, 0.3, 0.6) : k < 0.8 ? vec3(0.6, 0.9, 0.3) : vec3(0.3, 0.6, 0.9);
  float i = t < len.x ? 0.0 : t < len.x + len.y ? 1.0 : 2.0;
  float t0 = i == 0.0 ? 0.0 : i == 1.0 ? len.x : len.x + len.y;
  size.x = i == 0.0 ? len.x : i == 1.0 ? len.y : len.z;
  return vec2(m0 * 3.0 + i + min((t - t0) / size.x, 0.9999), q.y / size.y);
}
float rdBell(float x) { x = max(1.0 - x * x, 0.0); return x * x; }
${ultra ? `// Depth 0..1 of the grooves in the scanned 8 x 16 block lattice.
float rdPave(vec2 uv) {
  vec2 g = uv * vec2(8.0, 16.0); g.x -= fract(floor(g.y) * 0.5);
  vec2 e = (0.5 - abs(fract(g) - 0.5)) * vec2(0.2, 0.1);
  return 1.0 - smoothstep(0.002, 0.009, min(e.x, e.y));
}` : ''}
`;

/** Second set of masks and, on ultra, the view and sun directions in uv space. */
export const richSetup = (ultra: boolean) => /* glsl */ `
  float streak = 0.0, mottle = 0.0, unitR = 0.5, grit = 0.0, hollow = 0.0, walk = 0.0;
  vec2 unitId = vec2(0.0);
  bool hasUnit = false;
  vec4 r = vec4(0.5);
  ${ultra ? `if (fp < 0.15 && wear < 2) {
    vec2 rS = ml == 0 ? vec2(1.0 / 22.0, 1.0 / 34.0) : vec2(1.0 / 17.0);
    r = mix(vec4(0.5), textureGrad(rdMacro, vec3(mb * rS + 0.37, 4.0), mx / ms * rS, my / ms * rS), 1.0 - smoothstep(0.1, 0.15, fp));
  }
  streak = (r.g - 0.5) * 2.0; mottle = (r.b - 0.5) * 2.0;` : `// High reuses the first masks: no second lookup.
  streak = ml == 0 ? (m.b - 0.15) * 1.5 : (m.b - 0.25) * 1.2;
  mottle = ml == 0 ? tone * 0.8 : (m.a - 0.5) * 2.0;`}
  ${ultra ? `// uv travelled per metre of depth below the surface, along the view ray and toward the sun
  vec2 par = vec2(0.0), sun = vec2(0.0);
  float kPar = 1.0 - smoothstep(0.012, 0.022, fp), sunK = 0.0;
  if (kPar > 0.0 && (lay >= ${Lay.slab} && lay <= ${Lay.kerb} || layer == 18.0)) {
    vec3 N = nonPerturbedNormal, cx = cross(qy, N), cy = cross(N, qx);
    float det = dot(qx, cx);
    if (abs(det) > 1e-14) {
      vec3 gu = (cx * bx.x + cy * by.x) / det, gv = (cx * bx.y + cy * by.y) / det;
      vec3 V = normalize(rdVP);
      float vn = dot(V, N);
      vec3 t = (V - N * vn) / max(-vn, 0.25);
      par = vec2(dot(gu, t), dot(gv, t)) * kPar;
      #if NUM_SUN_LIGHTS > 0
      vec3 L = sunLights[0].direction;
      #elif NUM_DIR_LIGHTS > 0
      vec3 L = directionalLights[0].direction;
      #else
      vec3 L = N;
      #endif
      float ln = dot(L, N);
      vec3 tl = (L - N * ln) / max(ln, 0.25);
      sun = vec2(dot(gu, tl), dot(gv, tl));
      sunK = kPar * smoothstep(0.05, 0.25, ln) * (1.0 - rdNight);
    }
  }` : ''}
`;

export const richScatter = (ultra: boolean) => !ultra ? `
      huv += rdOff(floor((m.r - 0.5) * 5.0 + 4.5));` : /* glsl */ `
      float t = (m.r - 0.5) * 5.0 + 4.0;
      float i0 = floor(t), fr = fract(t);
      vec2 o0 = rdOff(i0), o1 = rdOff(i0 + 1.0);
      blend = smoothstep(0.4, 0.6, fr);
      huv2 = huv + o1; huv += blend < 1.0 ? o0 : o1;
      if (blend >= 1.0 || kMid <= 0.0) { if (blend > 0.5) huv = huv2; blend = 0.0; }`;

/** Laid units: bevelled arrises, per-unit tone, tilt and finish. */
export const richLaid = (ultra: boolean) => /* glsl */ `
      vec2 q = p.yx, size = vRdL.xy;
      float shift = vRdL.z, jw = 0.0035, bw = 0.012;
      vec2 fw = abs(pdx.yx) + abs(pdy.yx) + 0.0015;
      bool margin = false, swap = true, kerb = lay == ${Lay.kerb};
      if (lay == ${Lay.mixed}) {
        // u runs out from the kerb: a grey margin, then square tan slabs in framed bays
        size = vec2(0.6); shift = 0.0;
        margin = p.x < 0.9 && p.x > -0.5;
        if (margin) { size = vec2(0.6, 0.45); shift = 0.5; } else q.y -= 0.9;
      } else if (lay == ${Lay.cover}) { size = vec2(0.6, 0.9); shift = 0.0; jw = 0.006; }
      else if (kerb) { q = vec2(p.y + (pattern == 3 ? 0.25 : 0.0), 0.5); size = vec2(pattern == 3 ? 0.5 : layer == 11.0 ? 0.75 : 1.0, 4.0); shift = 0.0; jw = 0.0045; }
      else if (lay == ${Lay.ashlar}) { q = level ? p : mb; fw = fw.yx; swap = false; size = vec2(0.9, 0.45); shift = 0.5; jw = 0.0045; }
      else if (shift < 0.0) { jw = 0.0018; bw = 0.006; }
      else if (size.y < 0.25) bw = 0.009;
      vec2 g = rdCell(q, size, shift);
      ${ultra ? `if (kPar > 0.0 && lay <= ${Lay.kerb}) {
        // One step down into the recessed joint shows its far wall.
        vec2 pq = kerb ? vec2(par.y, 0.0) : par.yx;
        vec2 e0 = (0.5 - abs(fract(g) - 0.5)) * size;
        float depth = kerb ? 0.01 : shift < 0.0 ? 0.003 : 0.006;
        if (min(e0.x, e0.y) < jw + bw + length(pq) * depth) {
          float sunk = 1.0 - smoothstep(jw, jw + bw, min(e0.x, e0.y));
          vec2 q2 = q + pq * depth * sunk;
          g = rdCell(q2, size, shift);
          if (sunK > 0.0 && sunk > 0.05) {
            vec2 ss = size;
            vec2 sq = kerb ? vec2(sun.y, 0.0) : sun.yx;
            vec2 es = (0.5 - abs(fract(rdCell(q2 + sq * depth * sunk, ss, shift)) - 0.5)) * ss;
            rdShade = 1.0 - 0.6 * sunK * smoothstep(0.0, 0.5, sunk - (1.0 - smoothstep(jw, jw + bw, min(es.x, es.y))));
          }
          q = q2;
        }
      }` : ''}
      vec2 cell = floor(g), fc = g - cell;
      float h = rdHash(mod(cell, 1024.0) + 17.0), h2 = fract(h * 91.7), h3 = fract(h * 37.3);
      unitR = fract(h * 53.9); unitId = cell; hasUnit = true;
      vec2 e = min(fc, 1.0 - fc) * size;
      float jd = min(e.x, e.y), w = e.x < e.y ? fw.x : fw.y;
      float kH = 1.0 - smoothstep(0.08, 0.2, fp);
      bevel = (1.0 - smoothstep(jw, jw + bw + w, jd)) * (bw / (bw + w * 0.7));
      if (kMid > 0.0) {
        vec2 dir = sign(fc - 0.5) * (1.0 - smoothstep(vec2(jw), vec2(jw + bw + w), e));
        // each unit sits a little out of true
        vec2 bv = dir * (0.7 * bw / (bw + w)) * (1.0 - 0.3 * calm) + (vec2(h2, h3) - 0.5) * (kerb ? 0.05 : 0.03);
        hBevel = (swap ? bv.yx : bv) * kMid;
      }
      if (level && !kerb) hDirt = (1.0 - smoothstep(0.0, 0.05 + 0.1 * h3, jd)) * (0.35 + 0.65 * h2) * kH * age * (shift < 0.0 ? 0.4 : 1.0);
      hJoint = (1.0 - smoothstep(jw, jw + w, jd)) * min(1.0, (jw * 3.0) / w) * (shift < 0.0 ? 0.6 : 1.0);
      // modest slab-to-slab spread; the surface layer overlays its own on the regular district grids
      float tv = lay == ${Lay.slab} && shift >= 0.0 ? (h - 0.5) * 0.06 : (h - 0.5) * 0.12 + (h2 > 0.96 ? 0.05 : h2 < 0.04 ? -0.06 : 0.0);
      vec3 col = mix(vec3(1.0), (1.0 + tv) * mix(vec3(0.99, 1.0, 1.01), vec3(1.02, 1.0, 0.98), h3), kH);
      if (lay == ${Lay.mixed}) {
        // ordered tan fields of 7.2 x 4.2 m framed by one grey course
        vec2 bay = mod(cell, vec2(12.0, 7.0));
        if (margin || bay.x < 0.5 || bay.y < 0.5) col *= vec3(0.44, 0.62, 0.97);
      } else if (shift < 0.0) {
        // a white granite band crosses the walk every 9 m
        col *= 1.0 + 0.6 * (1.0 - smoothstep(0.225, 0.225 + fw.x, abs(fract(q.x / 9.0) - 0.5) * 9.0));
      } else if (vRdS.w > 0.0 && mod(cell.x, 8.0) < 0.5) col *= mix(1.0, vRdS.w, 0.6);
      hCol = col;
      hollow = (h2 - 0.5) * 0.08 * kH;
      rough += (h3 - 0.5) * 0.08 * kH;
      flip = h2 > 0.5;
      if (flip) { huv = huv.yx; hdx = hdx.yx; hdy = hdy.yx; }
      huv += vec2(h, h3) * 7.0;`;

export const RICH_UNIT = /* glsl */ `
      // Modelled slabs share a few texture cells; each cell gets its own finish.
      float row = floor(p.y / 0.3);
      unitId = vec2(floor((p.x + (mod(row, 2.0) < 0.5 ? 0.3 : 0.0)) / 0.6), row); hasUnit = true;
      unitR = rdHash(unitId + 3.0);
      hCol = vec3(0.94 + 0.12 * unitR);
      rough += (fract(unitR * 13.1) - 0.5) * 0.1;
      huv += vec2(unitR, fract(unitR * 7.3)) * 5.0;`;

/** Inside the scan lookup, before the first tap. */
export const RICH_PAVE_PAR = /* glsl */ `
      if (layer == 18.0 && kPar > 0.0) {
        vec2 st = par * hsc * 0.007;
        float z = 0.0, prev = 0.0, gap = 0.0;
        for (int i = 0; i <= 4; i++) {
          float zi = float(i) / 4.0, hz = rdPave(huv + st * zi);
          if (zi >= hz) { z = i == 0 ? 0.0 : mix(prev, zi, gap / max(gap + zi - hz, 1e-4)); break; }
          prev = zi; gap = hz - zi; z = zi;
        }
        if (sunK > 0.0 && z > 0.05) rdShade = 1.0 - 0.5 * sunK * smoothstep(0.0, 0.5, z - rdPave(huv + st * z + sun * hsc * 0.007 * z));
        huv += st * z;
      }`;

export const RICH_BLOCKS = /* glsl */ `
      if (layer == 18.0 && fp < 0.05) {
        // every scanned block takes its own tone and finish
        vec2 g = huv * vec2(8.0, 16.0);
        g.x -= fract(floor(g.y) * 0.5);
        float kb = 1.0 - smoothstep(0.02, 0.05, fp);
        unitId = floor(g); hasUnit = true;
        unitR = rdHash(mod(unitId, 512.0) + 5.0);
        hCol = vec3(1.0 + (unitR - 0.5) * 0.12 * kb);
        rough += (fract(unitR * 17.3) - 0.5) * 0.12 * kb;
      }`;

/** One more layer of aggregate: fine up close, coarser into the middle distance. */
export const richGrain = (ultra: boolean) => /* glsl */ `
    if (wear == 0 && level && layer < 2.5 && amt > 0.4 && fp < ${ultra ? '0.1' : '0.045'}) {
      const float G = ${(1 / GRAIN_METRES).toFixed(4)};
      ${ultra ? `if (fp < 0.03) {
        float kg = 1.0 - smoothstep(0.015, 0.03, fp);
        vec4 ag = textureGrad(rdMacro, vec3(p * G, 5.0), bx * G, by * G);
        rel *= 1.0 + (ag.z - 0.5) * 0.7 * kg;
        tn += (ag.xy * 2.0 - 1.0) * 0.22 * kg * (1.0 - 0.3 * calm);
        grit = clamp(grit * 0.6 + (ag.w - 0.5) * 2.0 * kg, -1.0, 1.0);
        rdHeight = clamp(rdHeight + (ag.w - 0.5) * 0.3 * kg, 0.0, 1.0);
      }
      if (fp > 0.006) {
        const mat2 C = mat2(0.4, 0.3, -0.3, 0.4) * G;
        float kg = smoothstep(0.006, 0.02, fp) * (1.0 - smoothstep(0.06, 0.1, fp));
        rel *= 1.0 + (textureGrad(rdMacro, vec3(C * p + 0.4, 5.0), C * bx, C * by).z - 0.5) * 0.6 * kg;
      }` : `const float gs = G * 0.8;
      float kg = 1.0 - smoothstep(0.025, 0.045, fp);
      // An explicit level skips anisotropic filtering.
      vec4 ag = textureLod(rdMacro, vec3(p * gs, 5.0), log2(max(fp * gs * 512.0, 1.0)) - 0.5);
      rel *= 1.0 + (ag.z - 0.5) * 0.6 * kg;
      tn += (ag.xy * 2.0 - 1.0) * 0.2 * kg * kMid * (1.0 - 0.3 * calm);
      grit = clamp(grit * 0.6 + (ag.w - 0.5) * 2.0 * kg, -1.0, 1.0);`}
    }`;

export const RICH_KERB = /* glsl */ `
    // The arris is rubbed pale and rounded off; tyres scuff the face here and there.
    float arris = rdBell((vRdUv.x - 0.14) / 0.05);
    float knock = arris * smoothstep(0.3, 0.8, unitR + m.g * 0.5) * kMid;
    float scuff = rdBell((vRdUv.x - 0.08) / 0.05) * smoothstep(0.3, 0.7, m.g + (unitR - 0.5) * 0.4) * kAlb;
    alb *= (1.0 + knock * 0.14) * (1.0 - scuff * 0.18);
    tn.x += (level ? -1.0 : 1.0) * rdBell((vRdUv.x - 0.15) / 0.06) * 0.3 * kMid;
    rough -= arris * 0.1;`;

/** Render's shared roughness breakup and wear, on everything but asphalt, lawn and soil. */
export const richWear = (ultra: boolean) => /* glsl */ `
  if ((wear == 1 || wear == 3) && wearState.x > 0.0 && fp < ${ultra ? '0.08' : '0.035'} && lay != ${Lay.none}) {
    int fam = code & 31;
    WearIn wi;
    wi.cls = metal > 0.5 ? WEAR_METAL : fam == 7 ? WEAR_WOOD : kind == 3 || fam == 11 ? WEAR_STONE : fam == 12 ? WEAR_PAINT : WEAR_CONCRETE;
    wi.k = clamp(0.6 + 0.6 * amt, 0.6, 1.3); wi.satin = wi.cls == WEAR_STONE ? 2.5 : 1.0;
    wi.pos = rdW; wi.n = rdN; wi.m = mb; wi.dx = vec2(fp, 0.0); wi.dy = vec2(0.0, fp);
    wi.T = vec3(1.0, 0.0, 0.0); wi.B = vec3(0.0, 0.0, -1.0);
    wi.above = -1.0; wi.walk = walk; wi.touch = 0.0; wi.corner = (1.0 - vRdCol.a) * 0.6; wi.dust = 0.0;
    wi.panel = vec3(hasUnit ? -1.0 : 0.0, 0.0, 0.0); wi.cell = unitId; wi.indoor = 0.0; wi.zones = 1.0;
    rdMasks = ${ultra ? 'r' : 'vec4(m.r, 0.4 + m.g * 0.4, m.a, 0.42 + m.b * 0.3)'};
    ${ultra ? `wi.k *= 1.0 - smoothstep(0.05, 0.08, fp);
    WearOut wo = wearApply(wi, alb, rough, metal);` : `// The lean path, carried further than its default reach.
    WearOut wo; wo.tilt = vec3(0.0); wo.haze = 0.0; wo.spec = 1.0; wo.dRough = 0.0;
    vec4 P0 = WEAR_T[wi.cls * 3] * vec4(wi.satin, 1.0, 1.0, 1.0);
    float wk = wi.k * wearState.x, wr = mix(rough, wearCeil(rough, P0.x), min(wk, 1.0));
    if (wearState.z > 0.5) wearReadZones(wi);
    wearLean(wi, P0, WEAR_T[wi.cls * 3 + 1], WEAR_T[wi.cls * 3 + 2], wk * (1.0 - smoothstep(0.02, 0.035, fp)), fp, false, alb, rough, metal, wr, wo);
    rough = clamp(wr, 0.04, 1.0);`}
    rdSpec = wo.spec;
  }`;

/** After the material is built. Rough, dusty ground loses some grazing sheen; rain restores it. */
export const RICH_MATERIAL = /* glsl */ `
#ifdef SR_LIT
material.specularF90 = mix(rdF90, 1.0, max(metalnessFactor, clamp(srWetness * srWetMask, 0.0, 1.0)));
#else
material.specularF90 = mix(rdF90, 1.0, metalnessFactor);
#endif
`;

export const richAO = (ultra: boolean) => /* glsl */ `
${ultra ? 'reflectedLight.directDiffuse *= rdShade; reflectedLight.directSpecular *= rdShade;' : ''}`;
