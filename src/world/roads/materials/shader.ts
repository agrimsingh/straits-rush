import { MACRO_METRES } from './macro';
import { Lay, SCAN_VARY, SCAN_VERTEX } from './scans';
import { SR_CONTROLS } from './hooks';
import { pbrGlsl } from '../../../render/materials/pbr/glsl';
import { RICH_BLOCKS, RICH_KERB, RICH_PAVE_PAR, RICH_UNIT, richGrain, richLaid, richPars, richScatter, richSetup, richWear } from './rich';

const inv = (i: number) => (1 / MACRO_METRES[i]).toFixed(5);
const VARYINGS = /* glsl */ `
varying vec2 vRdUv;
varying vec4 vRdCol;
varying vec3 vRdGlow;
flat varying vec4 vRdA;
flat varying vec4 vRdB;
flat varying vec4 vRdC;
`;

/**
 * Per-surface parameters, four vec4 each:
 *  [0] average linear albedo, 1/metres
 *  [1] roughness, metalness, normal strength, wear amount
 *  [2] code, wet, porosity, puddle
 *  [3] algae, contrast, 0, 0
 * code = family | wear << 5 | pattern << 8 | world << 11 | glow mode << 13 | kind << 15
 */
const lit = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : (+v.toPrecision(6)).toFixed(6));
/** Constant array: costs no uniform slots and no sampler. */
const table = (t: Float32Array) => `const vec4 rdLut[${t.length / 4}] = vec4[${t.length / 4}](${Array.from({ length: t.length / 4 }, (_, i) => `vec4(${[0, 1, 2, 3].map((k) => lit(t[i * 4 + k])).join(',')})`).join(',\n')});`;

export const vertexPars = (t: Float32Array, scans: string) => /* glsl */ `
attribute vec2 surf;
${table(t)}
${scans}
uniform float rdNight;
${VARYINGS}`;

export const vertexMain = (count: number) => /* glsl */ `
{
  int id = clamp(int(surf.x + 0.5), 0, ${count - 1});
  vec4 l0 = rdLut[id * 4], l1 = rdLut[id * 4 + 1], l2 = rdLut[id * 4 + 2], l3 = rdLut[id * 4 + 3];
  int code = int(l2.x + 0.5);
  int glowMode = (code >> 13) & 3;
  vRdUv = uv;
  vRdA = vec4(l2.x, l0.w, l3.y, l1.w);
  vRdB = vec4(l1.xyz, l2.y);
  vRdC = vec4(l2.zw, l3.x, 1.0 / l0.w);
  float g = glowMode == 0 ? 0.0 : surf.y * (glowMode == 2 ? smoothstep(0.3, 0.7, rdNight) : 1.0);
  vRdGlow = vColor.rgb * g;
  vRdCol = vec4(vColor.rgb * l0.rgb * (1.0 - 0.5 * min(g, 1.0)), vColor.a);
  ${SCAN_VERTEX}
}
`;

export const fragPars = (tier: number) => /* glsl */ `${VARYINGS}
${SCAN_VARY}
${pbrGlsl}
uniform sampler2DArray rdMacro;
uniform float rdWet;
uniform float rdNight;
uniform float rdWaterY;
uniform vec3 rdLawnGain;
float rdHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 rdOff(float i) { return fract(vec2(0.7548, 0.5698) * i + 0.31); }
${tier >= 2 ? richPars(tier >= 3) : ''}`;

/** Detail reach in metres per pixel: [albedo gone, relief gone]. */
const REACH = [[0.12, 0], [0.11, 0.03], [0.14, 0.04], [0.22, 0.08]];

/**
 * Texture taps per fragment on medium: near = wear + albedo + relief (3); mid = wear + albedo (2); far = wear (1).
 * High adds about one tap up close; the chunks in rich.ts extend this body on high and ultra.
 */
export const fragMain = (ownWet: boolean, tier = 1) => { const H = tier >= 2, U = tier >= 3; return /* glsl */ `
// "float rdAO" is the marker the structures layer looks for before building on this shader.
float rdAO = vRdCol.a;
float rdSpec = 1.0;${H ? ' float rdF90 = 1.0, rdShade = 1.0;' : ''}
float rdFill = 1.0, rdPool = 0.0, rdWetMask = vRdB.w, rdPorosity = vRdC.x, rdPuddleMask = vRdC.y, rdHeight = 0.5;
{
  mat3 toWorld = transpose(mat3(viewMatrix));
  vec3 rdVP = -vViewPosition;
  vec3 rdN = toWorld * nonPerturbedNormal;
  vec3 rdW = toWorld * (rdVP - viewMatrix[3].xyz);
  vec3 qx = dFdx(rdVP), qy = dFdy(rdVP);
  float fp = sqrt(length(qx) * length(qy)) + 1e-5; // metres per pixel
  const float farD = ${REACH[tier][0].toFixed(3)}, midD = ${Math.max(REACH[tier][1], 0.001).toFixed(3)};
  float kMid = ${tier === 0 ? '0.0' : '1.0 - smoothstep(midD * 0.6, midD, fp)'};
  float kAlb = (1.0 - smoothstep(farD * 0.6, farD, fp)) * pbrState.x;

  int code = int(vRdA.x + 0.5), wear = (code >> 5) & 7, pattern = (code >> 8) & 7, kind = (code >> 15) & 3;
  int sc = int(vRdS.x + 0.5), lay = (sc >> 6) & 15;
  float layer = float(sc & 63);
  bool proj = (code & 2048) != 0, level = abs(rdN.y) > 0.7;
  float amt = vRdA.w, a1 = min(amt, 1.0);
  vec2 flatUv = vec2(rdW.x, -rdW.z);
  #ifdef RD_GROUND
  // dominant-axis projection; fixed axes keep curved terrain continuous
  vec2 base = level ? flatUv : vec2(abs(rdN.x) > abs(rdN.z) ? rdW.z : rdW.x, rdW.y);
  #else
  vec2 base = proj && level ? flatUv : vRdUv;
  #endif
  vec2 bx = dFdx(base), by = dFdy(base), dx = bx, dy = by;

  int ml = wear == 0 ? 0 : wear == 2 ? 2 : 1;
  float ms = wear == 0 ? ${inv(0)} : wear == 2 ? ${inv(2)} : ${inv(1)};
  vec2 mb = base;
  #ifndef RD_GROUND
  if (wear == 0 && level) mb = vRdUv;
  ${H ? `// modelled slabs share a few small texture cells, so their weathering follows the world
  if (lay == ${Lay.unit} && level) mb = flatUv;` : ''}
  #endif
  if (kind == 1) { mb = vRdUv.yx * vec2(0.5, 3.0); ml = 4; ms = ${inv(1)}; }
  else if (!level && wear != 2) {
    // rotate the face frame so that +y points up the wall
    float h0 = (toWorld * qx).y, h1 = (toWorld * qy).y;
    float det = bx.x * by.y - bx.y * by.x;
    vec2 up = vec2(by.y * h0 - bx.y * h1, bx.x * h1 - by.x * h0) * sign(det);
    up = dot(up, up) > 0.0 ? normalize(up) : vec2(0.0, 1.0);
    up = abs(up.y) > 0.9 ? vec2(0.0, sign(up.y)) : abs(up.x) > 0.9 ? vec2(sign(up.x), 0.0) : up;
    mb = vec2(dot(base, vec2(up.y, -up.x)), dot(base, up));
    ml = 3; ms = ${inv(3)};
  }
  vec2 muv = mb * ms;
  vec2 mx = dFdx(muv), my = dFdy(muv);
  vec4 m = textureGrad(rdMacro, vec3(muv, float(ml)), mx, my);
  float tone = (m.r - 0.5) * 2.0;
  if (fp > 0.06) {
    float b = textureLod(rdMacro, vec3(mat2(0.8, 0.6, -0.6, 0.8) * rdW.xz * 0.004, 1.0), 1.0).r;
    tone += (b - 0.5) * 1.6 * smoothstep(0.06, 0.12, fp);
  }

  ${H ? richSetup(U) : ''}
  vec3 rel = vec3(1.0), hCol = vec3(1.0);
  float rough = vRdB.x, metal = vRdB.y, occ = 1.0;
  vec2 tn = vec2(0.0);
  float hJoint = 0.0, hDirt = 0.0;
  {
    float hsc = vRdA.y, age = vRdL.w, calm = level && wear < 2 ? rdNight : 0.0;
    vec2 p = base, pdx = bx, pdy = by, hBevel = vec2(0.0);
    if (lay == ${Lay.cover}) {
      // turn the world frame onto the corridor: x across, y along
      const mat2 R = mat2(0.9255, 0.3786, -0.3786, 0.9255);
      p = R * base; pdx = R * bx; pdy = R * by; kind = 3;
    }
    vec2 huv = p * hsc, hdx = pdx * hsc, hdy = pdy * hsc;${U ? ' vec2 huv2 = huv; float blend = 0.0;' : ''}${H ? ' float bevel = 0.0; bool flip = false;' : ''}
    bool laid = lay >= ${Lay.slab} && lay <= ${Lay.cover};

    if (lay == ${Lay.scatter} || lay == ${Lay.race}) {
      // Offsets change along a slow noise, so no repeat shows.
${H ? richScatter(U) : `      float t = (m.r - 0.5) * 5.0 + 4.0;
      huv += rdOff(floor(t + 0.5));`}
    } else if (laid && fp < ${H ? '0.2' : '0.12'}) {
${H ? richLaid(U) : `      // Medium: the same layouts with less arithmetic.
      vec2 q = p.yx, size = vRdL.xy;
      float shift = vRdL.z;
      if (lay == ${Lay.kerb}) { q = vec2(p.y + (pattern == 3 ? 0.25 : 0.0), 0.5); size = vec2(pattern == 3 ? 0.5 : layer == 11.0 ? 0.75 : 1.0, 4.0); shift = 0.0; }
      else if (lay == ${Lay.mixed}) { size = vec2(0.6); shift = 0.0; q.y -= 0.9; }
      else if (lay == ${Lay.ashlar}) { q = mb; size = vec2(0.9, 0.45); shift = 0.5; }
      vec2 g = q / size;
      g.x += shift < 0.0 ? floor(rdHash(vec2(mod(floor(g.y), 512.0), 9.0)) * 6.0) / 6.0 : shift * mod(floor(g.y), 2.0);
      vec2 cell = floor(g), fc = g - cell;
      float h = rdHash(mod(cell, 1024.0) + 17.0);
      vec2 e = (0.5 - abs(fc - 0.5)) * size;
      float jd = min(e.x, e.y), w = fp * 1.5 + 0.002;
      hJoint = (1.0 - smoothstep(0.004, 0.004 + w, jd)) * min(1.0, 0.012 / w);
      hDirt = (1.0 - smoothstep(0.0, 0.12, jd)) * h * kMid * age;
      vec3 col = vec3(0.94 + 0.12 * h);
      if (lay == ${Lay.mixed}) { vec2 bay = mod(cell, vec2(12.0, 7.0)); if (q.y < 0.0 || bay.x < 0.5 || bay.y < 0.5) col *= vec3(0.44, 0.62, 0.97); }
      else if (shift < 0.0) col *= abs(fract(q.x / 9.0) - 0.5) < 0.025 ? 1.6 : 1.0;
      else if (vRdS.w > 0.0 && mod(cell.x, 8.0) < 0.5) col *= mix(1.0, vRdS.w, 0.7);
      hCol = col;
      huv += h * 7.0;
`}${H ? `    } else if (lay == ${Lay.unit} && level) {${RICH_UNIT}
` : ''}    } else if (lay == ${Lay.studs}) {
      // 60 mm stud pitch on 0.3 m tiles
      vec2 c = fract(p / 0.06) - 0.5, t2 = abs(fract(p / 0.3) - 0.5);
      float k = 1.0 - smoothstep(0.006, 0.02, fp), r = length(c);
      float stud = 1.0 - smoothstep(0.2, 0.3, r);
      hBevel = c * 2.2 * stud * smoothstep(0.1, 0.25, r) * k;
      hCol = vec3(1.0 + (stud - 0.2) * 0.5 * k);
      hJoint = smoothstep(0.485, 0.495, max(t2.x, t2.y)) * k;
    }

    if (kAlb > 0.0 && lay != ${Lay.none}) {
${U ? RICH_PAVE_PAR : ''}
      vec3 a = textureGrad(pbrAlbedo, vec3(huv, layer), hdx, hdy).rgb;${U ? `
      if (blend > 0.0) a = mix(a, textureGrad(pbrAlbedo, vec3(huv2, layer), hdx, hdy).rgb, blend);` : ''}${H ? RICH_BLOCKS : ''}
      rel = a * vRdI.rgb;
      // Fine, legible aggregate by day, a little calmer after dark.
      if (wear == 0) rel = vec3(1.0 + (dot(rel, vec3(0.333)) - 1.0) * mix(1.6, 0.9, rdNight));
      rel = mix(vec3(1.0), clamp(1.0 + (rel - 1.0) * vRdA.z, 0.1, 3.0), kAlb);
      if (kMid > 0.0) {
        vec4 d = textureGrad(pbrData, vec3(${U ? 'blend > 0.5 ? huv2 : huv' : 'huv'}, layer), hdx, hdy);
        // fine relief sparkles under lamps far away, so it is damped with distance after dark
        float damp = 1.0 - calm * ((wear == 0 ? 0.15 : 0.45) + 0.3 * smoothstep(0.008, 0.04, fp));
        tn = (d.xy * 2.0 - 1.0) * (vRdB.z * kMid * damp);${H ? `
        if (flip) tn = tn.yx;
        grit = clamp((d.w - vRdS.y) * 5.0, -1.0, 1.0) * kMid;` : ''}
        rough = clamp(rough + (d.z - vRdI.a) * kMid * (1.0 - (wear == 0 ? 0.2 : 0.6) * calm), 0.05, 1.0);
        occ = clamp(1.0 - vRdS.z * max(vRdS.y - d.w, 0.0) * kMid + 0.06 * kMid * min(vRdS.z, 1.0), 0.4, 1.1);
        rdHeight = clamp(0.5 + (d.w - 0.5) * kMid, 0.0, 1.0);
      }
    } else if (pbrState.x < 0.5 && fp < farD) rel = vec3(1.0 + (textureGrad(rdMacro, vec3(muv * 9.0, float(ml)), mx * 9.0, my * 9.0).r - 0.5) * 0.5);
    ${H ? richGrain(U) : ''}
    tn += hBevel;
    if (lay == ${Lay.cover}) tn = mat2(0.9255, -0.3786, 0.3786, 0.9255) * tn;
    if (laid || lay == ${Lay.studs}) {
      rel *= ${H ? '1.0 - (0.35 + 0.2 * unitR) * hJoint - 0.06 * bevel' : '1.0 - 0.5 * hJoint'};
      rough = mix(rough, 0.9, hJoint);
      rdHeight -= hJoint * 0.3;
      occ *= 1.0 - 0.4 * hJoint;
    }
  }
  float grain = dot(rel, vec3(0.333)) - 1.0;
  vec3 alb = vRdCol.rgb * hCol * rel * mix(1.0, occ, 0.5);
  float basin = 0.0;

  float paintK = 0.0;
  if (pattern != 0) {
    vec2 p = base; // metres
    float w = max(abs(bx.x) + abs(bx.y), abs(by.x) + abs(by.y)) * 0.7 + 1e-4;
    if (pattern == 1) { // corrugation, 80 mm pitch
      float ph = p.x * 78.54, k = kMid * (1.0 - smoothstep(0.01, 0.035, w));
      tn.x -= cos(ph) * 0.55 * k;
      alb *= 1.0 + sin(ph) * 0.12 * k;
    } else if (pattern != 4) { // hazard diagonals, or alternate 0.5 m kerb bands
      float q = pattern == 2 ? (p.x + p.y) * 4.0 : p.y + 0.25, e = w * (pattern == 2 ? 5.6 : 1.0);
      float s = abs(fract(q) - 0.5) - 0.25;
      float fk = 1.0 - smoothstep(0.1, 0.4, e), dark = smoothstep(-e, e, s);
      paintK = dark * fk + 0.5 * (1.0 - fk);
      alb *= mix(0.53, mix(1.0, 0.07, dark), fk);
    } else { // joints: 1.2 m hoarding panels or 3 m concrete slabs
      float per = (code & 31) == 12 ? 1.2 : 3.0;
      vec2 d = abs(fract(p / per + 0.5) - 0.5) * per;
      alb *= 1.0 - 0.6 * (1.0 - smoothstep(0.004, 0.004 + w, min(d.x, d.y))) * min(1.0, 0.012 / w);
    }
  }

  float done = 0.0, polish = 0.0;
  if (ml == 0) { // asphalt
    alb *= tone * 0.22 * amt + 1.0;
    rough += tone * 0.08 * a1;
    float ravel = m.b * a1;
    alb *= (1.0 + 0.05 * ravel) * (1.0 - 0.22 * m.g * a1);
    rough += ravel * 0.08 - m.g * 0.05 * a1;${U ? `
    float on = clamp((amt - 0.2 - rdHash(mod(floor(muv), 512.0)) * 0.8) * 6.0, 0.0, 1.0) * a1;
    float cw = 0.1 + fp * 4.0;
    if (amt > 1.0) alb *= 1.0 - 0.3 * smoothstep(0.9 - cw, 0.9, m.a) * (0.2 / (0.1 + cw)) * on * kAlb;` : ''}
    if (lay == ${Lay.race}) {
      // The racing surface keeps the structure of the street under it: traffic lanes with polished
      // wheel tracks, the odd resurfaced run and sealed seams between the paver's passes.
      float u = vRdUv.x / 3.5, lane = floor(u), lx = (fract(u) - 0.5) * 3.5;
      float run = floor(vRdUv.y / 64.0 + rdHash(vec2(lane + 40.0, 3.0)));
      float lh = rdHash(vec2(lane + 40.0, mod(run, 512.0)));
      float fresh = step(0.84, lh);
      float w = fp + 0.01, seam = 1.0 - smoothstep(0.012, 0.012 + w, 1.75 - abs(lx));
      float wx = (abs(lx + tone * 0.5) - 0.85) / (0.55 + fp);
      polish = max(1.0 - wx * wx, 0.0) * clamp(0.75 + tone * 0.8 + (fract(lh * 7.0) - 0.5) * 0.5, 0.3, 1.0) * (1.0 - 0.6 * fresh);
      float drip = max(1.0 - lx * lx / 0.2, 0.0) * clamp(0.5 + tone * 1.5 + m.g, 0.0, 1.0);
      alb *= (fresh > 0.5 ? 0.88 : 1.01 + 0.12 * lh) * (1.0 - 0.18 * polish - 0.05 * drip) * (1.0 - 0.12 * seam * min(1.0, 0.03 / w));
      rough += (lh - 0.5) * 0.06 - 0.06 * polish - 0.04 * fresh;
    }
    basin = -tone * 0.9;
    rdHeight = clamp(rdHeight + tone * 0.25, 0.0, 1.0);
    rdPool = 1.0;
    // Open-textured tarmac returns less grazing sky light than a smooth dielectric. Late light is left alone.
    #ifdef SR_SHARED
    float noon = smoothstep(0.35, 0.75, srSunDir.y);
    #else
    const float noon = 1.0;
    #endif
    rdSpec = mix(1.0, 0.65, noon * (1.0 - rdWet));
    alb *= mix(1.0, 0.92, noon);
  } else if (ml == 1) { // paving, soil, objects
    float moss = m.b * max(amt - 0.4, 0.0);
    if (wear == 1) {
      rdPool = 1.0;
      float low = clamp((0.5 - rdHeight) * 5.0, 0.0, 1.0);
      float dirt = clamp(m.g * amt * (1.0 + low * 0.6) + low * 0.25 * a1 - grain * 0.3, 0.0, 1.0);
      if (kind == 2 && kAlb > 0.0) {
        // Each slab or panel ages on its own, breaking up the repeat.
        vec2 cell = vRdUv / 3.0;
        float h = rdHash(mod(floor(cell), 1024.0));
        float kv = kAlb * amt;
        alb *= 1.0 + (h - 0.5) * 0.24 * kv;
        if (h > 0.93) dirt += 0.35 * kv;
        else if (h < 0.05) alb *= 1.0 + 0.12 * kv;
        rough += (fract(h * 7.13) - 0.5) * 0.14 * kv;
        if (pattern == 0) {
          vec2 e2 = (0.5 - abs(fract(cell) - 0.5)) * 3.0;
          float w = fp + 0.004, je = min(e2.x, e2.y);
          alb *= 1.0 - 0.4 * (1.0 - smoothstep(0.006, 0.006 + w, je)) * min(1.0, 0.015 / w) * kAlb;
          dirt += (1.0 - smoothstep(0.0, 0.25 + tone * 0.2, je)) * 0.2 * kv;
        }
      }
      dirt = min(dirt, 1.0);
      dirt = min(dirt * 0.7 + hDirt * 0.6, 1.0) * 0.65;
      alb *= (1.04 + tone * 0.26 * a1) * mix(vec3(1.0), vec3(0.62, 0.59, 0.54), dirt * 0.75);
      alb = mix(alb, alb * vec3(0.62, 0.72, 0.48), clamp(moss * (0.25 + low * 1.2), 0.0, 0.7));
      rough += dirt * 0.12 + low * 0.35;${H ? `
      // People keep to the middle of a footway; u runs out from the kerb.
      if (!proj) walk = rdBell((fract(vRdUv.x / 4.0 + tone * 0.08) - 0.45) / 0.3) * (0.6 + 0.4 * smoothstep(-0.5, 0.5, mottle));
      else walk = smoothstep(0.1, 0.7, -mottle) * 0.6;
      alb *= 1.0 - 0.07 * walk;
      rough -= 0.06 * walk;` : ''}
    } else {
      alb *= (1.0 + tone * 0.22 * amt) * (1.0 - 0.25 * min(m.g * amt, 1.5));
      if (wear == 4) alb *= mix(vec3(1.0), vec3(0.85, 1.1, 0.7), clamp(moss, 0.0, 1.0));
    }
    rough -= tone * 0.05 * a1;
    basin = (m.a - 0.5) * 2.0;
  } else if (ml == 4) { // kerb: u is height up the face, then depth across the top
    float unitH = rdHash(vec2(mod(floor(vRdUv.y / (pattern == 3 ? 0.5 : layer == 11.0 ? 0.75 : 1.0)), 1024.0), 3.0));
    float foot = 1.0 - smoothstep(0.01, 0.2 + tone * 0.12 + m.g * 0.1, vRdUv.x + grain * 0.05);
    float back = smoothstep(0.2, 0.32, vRdUv.x + tone * 0.08);
    float grime = clamp(0.12 + foot * 0.95 + back * 0.55 + m.g * 0.9 + m.b * 0.25 + (unitH - 0.5) * 0.5, 0.0, 1.0);
    if (pattern == 3) {
      // faded, chipped paint shows bare concrete
      float chip = smoothstep(0.45, 0.85, m.g * 0.8 + m.b * 0.5 + (unitH - 0.5) * 0.5 + (0.5 - rdHeight) * 1.5 + abs(grain) * 0.8 + 0.15);
      alb = mix(alb, vRdCol.rgb * rel * 0.5, chip * mix(0.35, 0.8, paintK));
      alb *= mix(vec3(0.88, 0.86, 0.82), vec3(1.5), paintK);
    } else alb *= 0.9 + unitH * 0.16;
    alb *= mix(vec3(1.0), vec3(0.45, 0.42, 0.37), grime * 0.45);
    alb = mix(alb, alb * vec3(0.7, 0.78, 0.55), clamp(m.b * (foot + back) * 0.6, 0.0, 0.6));
    rough += grime * 0.1;${H ? RICH_KERB : ''}
  } else if (ml == 2) { // lawn: shifts balance around the requested mean
    float dry = clamp(m.g * a1 + m.g * grain * 0.5, 0.0, 1.0), bare = smoothstep(0.3, 0.9, m.b - grain * 0.6) * a1;
    vec3 c = mix(vec3(1.0), vec3(1.7, 1.15, 1.2), dry) * (1.0 + tone * 0.28 + (m.a - 0.5) * 0.4);
    alb *= c * mix(vec3(1.0), rdLawnGain, a1);
    alb = mix(alb, vec3(0.1, 0.072, 0.043) * clamp(1.0 + grain, 0.4, 1.8), bare * 0.6);
    rough -= tone * 0.06;
    rdHeight = clamp(rdHeight - bare * 0.3, 0.0, 1.0);
    basin = tone;
  } else { // walls
    float st = m.g * amt, drip = m.a * amt;
    float hw = rdW.y - rdWaterY;
    if (wear == 1) {
      if (kind == 2 && kAlb > 0.0) {
        // formwork panels, with runoff hanging from each lift
        vec2 cell = mb / vec2(2.4, 2.0);
        float h = rdHash(mod(floor(cell), 1024.0));
        vec2 e2 = (0.5 - abs(fract(cell) - 0.5)) * vec2(2.4, 2.0);
        float w = fp + 0.004, je = min(e2.x, e2.y);
        alb *= 1.0 + (h - 0.5) * 0.1 * kAlb;
        alb *= 1.0 - 0.25 * (1.0 - smoothstep(0.006, 0.006 + w, je)) * min(1.0, 0.015 / w) * kAlb;
      }
      float stain = clamp(st * 0.55 + drip * (kind == 2 ? 0.4 : 0.25) + (1.0 - vRdCol.a) * 0.4 - grain * 0.3, 0.0, 0.85);
      alb *= (1.05 + tone * 0.26 * a1) * mix(vec3(1.0), vec3(0.45, 0.435, 0.4), stain);
      // splash-back where walls meet the lowland, and ochre seepage
      float splash = (1.0 - smoothstep(0.1, 1.3 + (m.b - 0.3) * 1.2, hw - 3.0)) * smoothstep(2.4, 3.0, hw) * a1 * 0.7;
      alb *= mix(vec3(1.0), vec3(0.72, 0.64, 0.54), splash * 0.8);
      float seep = smoothstep(0.4, 0.7, m.b - tone * 0.2) * a1;
      alb = mix(alb, alb * vec3(0.62, 0.68, 0.5), seep * 0.35);
      rough += stain * 0.05;
      done = 1.0;
    } else {
      alb *= (1.0 + tone * 0.22 * amt) * mix(vec3(1.0), vec3(0.6, 0.59, 0.55), clamp((st + drip * 0.5) * 0.6, 0.0, 0.8));
      rough += st * 0.05;
    }
  }

  float algae = vRdC.z;
  float over = rdW.y - rdWaterY;
  if (algae > 0.0 || (done > 0.0 && over < 2.6)) {
    // tidal zone: always-wet foot, dark growth up to high water, a pale salt line above
    float t = over - (m.b - 0.2) * 0.7 - m.g * 0.35 + grain * 0.3;
    float vert = step(rdN.y, 0.7);
    float band = (1.0 - smoothstep(0.3, 1.3, t)) * vert;
    float growth = max(min(algae * 1.5, 1.2), 0.7 * done);
    float cover = clamp(growth * band + algae * (m.b - 0.5) * 2.0 + max(algae - 0.8, 0.0) * 4.0, 0.0, 0.92);
    float salt = (1.0 - smoothstep(0.0, 0.15 + fp, abs(over - m.b * 0.3 - 1.45))) * vert * (1.0 - smoothstep(0.05, 0.3, fp));
    alb *= 1.0 + salt * 0.25;
    alb *= 1.0 - 0.22 * vert * (1.0 - smoothstep(0.9, 2.0, over - 0.3 * m.g));
    alb = mix(alb, vec3(0.045, 0.05, 0.025) * clamp(1.0 + grain * 0.8 + (m.b - 0.3) * 0.8, 0.3, 2.0), cover);
    rough = mix(rough, 0.45, cover * max(band, algae));
  }

  ${H ? richWear(U) : ''}

  // After dark: a mid-grey, neutral road with a faint, broken sheen where tyres have polished it.
  if (rdNight > 0.0 && level && (kind == 3 || wear == 0)) {
    if (wear == 0) {
      float dv = clamp(rough - vRdB.x, -0.2, 0.2);
      float worn = clamp(polish * 0.9 + smoothstep(0.0, 0.6, -tone) * 0.6 + m.g * 0.3, 0.0, 1.0);
      float gl = clamp(0.62 - 0.17 * worn + dv * 0.6 + m.b * 0.05 - clamp(grain, -0.4, 0.6) * 0.15${H ? ' + grit * 0.05' : ''}, 0.45, 0.7);
      rough = mix(rough, gl, rdNight);
      alb *= mix(vec3(1.0), vec3(0.92, 1.0, 1.12) * 1.6 * (1.0 + tone * 0.12), rdNight);
      rdFill = 1.0 - 0.4 * rdNight;
    } else {
      rough = mix(rough, max(0.5 + 0.05 * tone + clamp(rough - vRdB.x, -0.08, 0.3) * 0.6, 0.46), rdNight);
      rdFill = 1.0 - 0.1 * rdNight;
    }
  }
  ${H ? `if (level && wear < 2 && kind != 1) {
    // Rain gathers in ruts and low slabs, and its film breaks up over the grain.
    float pool = ${U ? '(r.r - 0.5) * 1.4' : '-basin * 0.3'} + hollow;
    rdHeight = clamp(rdHeight - pool + grit * 0.12, 0.0, 1.0);
    basin += hollow * 2.0;
  }
  if (wear != 3) rdF90 = mix(1.0, 0.7, smoothstep(0.55, 0.95, rough));
  if (wear == 0) rdSpec *= 1.0 + grit * 0.3;` : ''}
  float flatN = 0.0;
${ownWet ? `  // stand-in wet look, used only when no render weather hook is installed
  if (rdWet > 0.001 && rdWetMask > 0.0) {
    float up = smoothstep(0.55, 0.9, rdN.y);
    float soak = wear == 2 ? min(1.0, rdWetMask * 1.8) : rdWetMask;
    float side = rdN.y > 0.7 ? 1.0 : mix(0.0, ml == 3 ? 0.25 + 0.6 * m.g : 0.5, smoothstep(-0.6, -0.1, rdN.y));
    float low = basin * 0.5 - (rdHeight - 0.5) * 0.35;
    float wetK = clamp(rdWet * 1.5 - 0.25 + low * 0.5, 0.0, 1.0) * side, film = wetK * rdWetMask;
    float allow = rdPuddleMask * rdWetMask * smoothstep(0.94, 0.985, rdN.y) * (1.0 - smoothstep(0.3, 0.7, metal)) * smoothstep(0.2, 0.5, rough);
    float lvl = 0.36 - 0.27 * rdWet * allow + grain * 0.06;
    float pud = smoothstep(lvl, lvl + 0.025 + fp, low) * smoothstep(0.0, 0.2, allow * rdWet);
    float por = clamp(sqrt(rdPorosity) * mix(0.3, 1.05, smoothstep(0.3, 0.8, rough)), 0.0, 1.0) * (1.0 - metal);
    float lm = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(alb, max(mix(vec3(lm), alb, 1.2), 0.0) * mix(1.0, 0.32, por), max(wetK * soak, pud)) * (1.0 - 0.2 * pud);
    float target = mix(0.45, clamp(0.2 - low * 0.25 + grain * 0.15, 0.1, 0.5), up) + 0.06 * (1.0 - kMid) * up;
    rough = mix(mix(rough, min(rough, target), film), min(rough, 0.05), pud);
    flatN = clamp(film * 0.3 * up + pud, 0.0, 1.0);
  }` : ''}
  diffuseColor = vec4(alb, opacity);
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = metal;
  totalEmissiveRadiance += vRdGlow;
  if (kMid > 0.0) {
    tn *= (1.0 - flatN) * 1.2;
    vec3 px = cross(qy, normal), py = cross(normal, qx);
    vec3 T = px * dx.x + py * dy.x, B = px * dx.y + py * dy.y;
    float det = max(dot(T, T), dot(B, B));
    if (det > 0.0) normal = normalize(normal + (T * tn.x + B * tn.y) * inversesqrt(det));
  }
  rdAO *= min(occ, 1.0);
}
${SR_CONTROLS}`; };

/** Baked occlusion also trims direct light, matching the contact shading builders author against. */
export const FRAG_AO = /* glsl */ `
reflectedLight.indirectDiffuse *= rdAO * rdFill;
reflectedLight.directDiffuse *= mix(1.0, rdAO, 0.6);
reflectedLight.indirectSpecular *= rdAO;
reflectedLight.directSpecular *= rdAO;
#ifdef SR_CITY
// Lamp pools on dark asphalt and paving read weakly at exposure; lift only their share after dark.
float rdLift = 1.0 + 0.6 * rdPool * smoothstep(0.6, 1.0, rdNight);
#ifdef SR_BAKE_API
rdLift = mix(rdLift, 1.0, srBakeCover(srWorld));
#endif
reflectedLight.directDiffuse *= rdLift;
reflectedLight.directSpecular *= mix(1.0, rdLift, 0.5);
if (rdFill < 1.0) {
  // Overlapping lamps flatten the road; ease their weak spill a little so the pools stay readable.
  float rdE = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.02);
  reflectedLight.directDiffuse *= mix(1.0, mix(0.7, 1.0, smoothstep(0.05, 0.6, rdE)), (1.0 - rdFill) * 2.5);
}
#endif
`;

/** Specular trim shared by every tier. Kept apart from FRAG_AO. */
export const SPEC_AO = /* glsl */ `
reflectedLight.directSpecular *= rdSpec;
reflectedLight.indirectSpecular *= rdSpec;
// Dry tarmac answers lamps but mirrors little of the sky, which would tint it blue.
if (rdFill < 0.95) reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, vec3(0.333))) * 0.7, (1.0 - rdFill) * 2.5 * (1.0 - rdWet));
`;
