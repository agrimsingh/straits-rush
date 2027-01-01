// Night materials of the conservatories: grazed steel arches, coated glazing and an interior lit offline.
// The code joins the three shader extensions this landmark already has, so no draw call is added.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { GEO_ON } from './conservatories-geo-look';
import { F2_COMMON, F2_GLASS, F2_LEAF, F2_LEAF_CODE, F2_VERT, F2_VPARS } from './conservatories-fit2';
import { CL_COMMON, CL_FLOOR_CODE, CL_VARYING } from './conservatories-light';
import { CM_ATLAS, CM_RANGE } from './conservatories-mat-atlas';
import { BRANCH_LIVE, INSIDE, PASSAGE } from './shape';

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
blank.needsUpdate = true;
const hallTex = { value: blank as THREE.Texture };
/** x: atlas loaded, y: 1 while the Flower Dome is open. */
export const cmState = { value: new THREE.Vector4(0, 0, 0, 0) };

const U = { uCmS: cmState };
const DECL = 'uniform vec4 uCmS;\n';

const lane = [0, 0.25, 0.5, 0.75, 1].map((f) => PASSAGE.at(INSIDE[0] - 8 + (INSIDE[1] - INSIDE[0] + 16) * f));
const v2 = (p: readonly number[]) => `vec2(${p[0].toFixed(1)}, ${p[1].toFixed(1)})`;
const LANE = lane.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]);
const seg = (i: number) => `cmSeg(c.xz, ${v2(lane[i])}, ${v2(lane[i + 1])})`;
/** Whether the night layer shows for this camera. It steps aside for anyone driving into the passage. Keep cmShown() in step. */
const GATE = /* glsl */`
const vec3 CM_O = vec3(1360.0, 4.0, -130.0);
float cmSeg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
bool cmOn() {
  if (uCmS.x < 0.5 || uCmS.y > 0.5 || uLmNight < 0.5) return false;
  ${BRANCH_LIVE ? 'return false;' : `
  vec3 c = cameraPosition - CM_O;
  if (c.y < 12.0 && c.x > 70.0 && c.x < 150.0 && c.z > -30.0 && c.z < 95.0) {
    float d = min(min(${seg(0)}, ${seg(1)}), min(${seg(2)}, ${seg(3)}));
    if (d < 9.0) return false;
  }`}
  return true;
}
`;

/** cmOn() on the CPU, for a camera at world (x, y, z). */
export function cmShown(x: number, y: number, z: number, night: number): boolean {
  if (BRANCH_LIVE || cmState.value.x < 0.5 || cmState.value.y > 0.5 || night < 0.5) return false;
  const cx = x - 1360, cy = y - 4, cz = z + 130;
  if (cy < 12 && cx > 70 && cx < 150 && cz > -30 && cz < 95) {
    for (let i = 0; i < 4; i++) {
      const [ax, az] = LANE[i], dx = LANE[i + 1][0] - ax, dz = LANE[i + 1][1] - az;
      const t = Math.min(1, Math.max(0, ((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(cx - ax - dx * t, cz - az - dz * t) < 9) return false;
    }
  }
  return true;
}

const COMMON = GATE + /* glsl */`
vec3 cmAdd = vec3(0.0);
float cmKeep = 1.0;
float cmLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float cmEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
// Display-referred linear colour to scene radiance.
vec3 cmScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * cmEx();
}
float cmLine(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / max(px, 1e-4), 0.0, 1.0) * (h / e); }
float cmGrid(float x, float period, float h, float px) { return mix(cmLine((fract(x / period + 0.5) - 0.5) * period, h, px), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
vec3 cmLamp(float w) { return mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.72, 0.45), clamp(w, 0.0, 1.0)); }
`;

export const CM_LIT = /* glsl */`
  reflectedLight.directDiffuse *= cmKeep; reflectedLight.indirectDiffuse *= cmKeep;
  reflectedLight.directSpecular *= cmKeep; reflectedLight.indirectSpecular *= cmKeep;
  totalEmissiveRadiance += cmAdd;`;

// ---------------------------------------------------------------- steel
export const CM_STEEL_U = U;
export const CM_STEEL_PARS = DECL + COMMON + /* glsl */`
// Light reaching a point on an arch from the fittings at both feet.
float cmGraze(float dS, float dN) {
  float r = 26.0;
  return exp(-dN / r) + 0.9 * exp(-dN / 10.0) + 0.8 * exp(-dS / (r * 0.9)) + 0.6 * exp(-dS / 10.0);
}
`;

/** lmU0.y: 2 arch, 3 strut, 4 and 5 gridshell members and other surfaces the night layer replaces. */
export const CM_STEEL_CODE = /* glsl */`
  int cmRole = int(lmU0.y + 0.5);
  if (cmRole >= 2 && cmOn()) {
    if (cmRole >= ${GEO_ON ? 2 : 4}) discard;
    vec3 N = lmWorldN;
    vec3 V = normalize(cameraPosition - vLmWorld);
    vec3 sky = vec3(0.6, 0.75, 1.0) * (0.02 + 0.025 * (0.5 + 0.5 * N.y));
    vec3 col = vec3(0.0);
    if (cmRole == 2) {
      // uv.x = (arch * 8 + face) * 16 + 0..2 across; uv.y = metres from the south foot; lmU1.x = arch length.
      float id = floor((vLmUv.x + 4.0) / 16.0);
      float x = vLmUv.x - id * 16.0, face = mod(id, 8.0), arch = floor(id / 8.0);
      float wid = 2.0;
      float across = clamp(x / wid, 0.0, 1.0);
      float dS = vLmUv.y, dN = max(lmU1.x - dS, 0.0), d = min(dS, dN);
      float seed = lmH(vec2(arch, 3.7));
      // Welded plate seams across the girder.
      float px = max(fwidth(dS), 1e-3), pxa = max(fwidth(x), 1e-3);
      float seg = 6.0 + seed * 1.5, along = dS + seed * 3.0;
      float seam = cmGrid(along, seg, 0.015, px);
      bool web = face > 0.5 && face < 2.5;
      if (web) seam = max(seam, cmLine(x - wid * 0.5, 0.01, pxa) * 0.4);
      float plate = lmH(vec2(floor(along / seg), arch * 1.3 + face * 0.37));
      float streak = lmN(vec2(x * 5.0 + id * 3.1, dS * 0.3));
      float alb = (0.96 + 0.07 * plate) * (1.0 - 0.35 * seam) * (0.96 + 0.08 * streak);
      float g = cmGraze(dS, dN) * (0.88 + 0.24 * seed);
      // The beam enters at the inner edge and opens as it climbs.
      float c0 = 0.15 + 0.2 * seed, wdt = 0.4 + d * 0.012;
      float bq = (across - c0) / wdt, beam = exp(-bq * bq);
      float f;
      if (face < 0.5) f = 1.15 * (0.8 + 0.3 * sin(across * 3.1416));
      else if (face < 1.5) f = 0.38 + 1.0 * beam;
      else if (face < 2.5) { float cq = (across - 0.25) / wdt; f = 0.3 + 0.55 * exp(-cq * cq); }
      else f = 0.25 + 0.1 * across;
      f = mix(0.75, f, 1.1);
      vec3 tint = vec3(1.0, 0.94, 0.86);
      // The two westernmost Cloud Forest legs take a blue accent low down.
      float blue = 0.5 * step(109.5, arch) * exp(-dN / 14.0);
      tint = mix(tint, vec3(0.4, 0.5, 1.0), clamp(blue * 1.4, 0.0, 0.8));
      float E = (g * f + 0.1 * (0.6 + 0.6 * f)) * 1.15;
      // Satin paint: each plate sits a little differently and catches its own sheen.
      vec3 Np = normalize(N + vec3(0.0, (plate - 0.5) * 0.1, 0.0));
      vec3 L = normalize(vec3(0.0, -1.0, 0.0) + N * 0.5);
      float sheen = pow(max(dot(reflect(-V, Np), L), 0.0), 8.0) * 0.5;
      col = tint * E * 0.5 * alb * (1.0 + sheen) + sky * (face > 2.5 ? 1.6 : 1.0);
    } else {
      float face = 0.45 + 0.8 * clamp(0.55 - N.y * 0.8, 0.0, 1.2);
      col = vec3(1.0, 0.94, 0.86) * (vLmInfo.z * 0.8 + 0.3 + 0.1) * face * 0.6 * 1.15 + sky;
    }
    cmAdd = cmScene(col);
    cmKeep = 0.2;
    totalEmissiveRadiance = vec3(0.0);
    lmS1.x = 0.0;
  } else if (cmRole == 2) {
    // Without the night layer the original flood falls off from the nearer foot.
    float d = max(min(vLmUv.y, lmU1.x - vLmUv.y), 0.0);
    totalEmissiveRadiance = t3.rgb * lmCol * (t8.x + 1.1 * exp(-d / t5.z * 1.8)) * uLmNight * vLmInfo.y * uLmGlow;
  }`;

// ---------------------------------------------------------------- glass
const HALL = /* glsl */`
// Broad pools of light inside the halls.
float cmPool(vec3 P) { return smoothstep(0.3, 0.8, lmN(P.xz * 0.09 + P.y * 0.07) * 0.7 + lmN(P.xz * 0.23 + 7.0) * 0.3); }
`;
export const CM_GLASS_U = U;
export const CM_GLASS_PARS = DECL + COMMON + HALL + (GEO_ON ? CL_COMMON + F2_COMMON : '') + /* glsl */`
// Dusk surroundings seen in the glazing: sky above, a dark tree line, and lamps along the shore.
vec3 cmEnv(vec3 R) {
  float az = atan(R.z, R.x);
  float up = R.y;
  vec3 sky = mix(vec3(0.05, 0.085, 0.14), vec3(0.02, 0.045, 0.1), smoothstep(0.0, 0.8, up));
  float west = max(dot(normalize(R.xz + 1e-4), normalize(vec2(-0.92, 0.39))), 0.0);
  sky += vec3(0.06, 0.055, 0.055) * west * west * exp(-max(up, 0.0) * 5.0);
  float cl = lmN(vec2(az * 3.0, up * 7.0)) * 0.65 + lmN(vec2(az * 9.0, up * 18.0)) * 0.35;
  sky *= 0.75 + 0.6 * smoothstep(0.35, 0.75, cl);
  float tree = 0.06 + 0.1 * lmN(vec2(az * 7.0, 1.0)) + 0.04 * lmN(vec2(az * 31.0, 2.0));
  float open = smoothstep(tree - 0.02, tree + 0.02, up);
  vec3 ground = vec3(0.008, 0.01, 0.01);
  vec2 lc = vec2(az * 40.0, up * 40.0);
  float lampOn = step(0.95, lmH(floor(lc))) * (1.0 - smoothstep(0.1, 0.35, length(fract(lc) - 0.5))) * step(-0.12, up) * step(up, 0.08);
  ground += vec3(1.0, 0.8, 0.55) * lampOn * 0.4;
  return mix(ground, sky, open);
}
`;

/** lmU0.y = 1 on Cloud Forest. vLmUv.y carries the bay in steps of 1000. */
export const CM_GLASS_CODE = /* glsl */`
  if (cmOn()) {
    ${GEO_ON ? 'if (lmU0.z < 1.5) discard;' : ''}
    vec3 P = vLmWorld - CM_O;
    vec3 V = normalize(vLmWorld - cameraPosition);
    bool cf = lmU0.y > 0.5;
    bool cap = reach < 0.5;
    vec2 px = max(gw * cellS, vec2(1e-3));
    vec2 pid = floor(gg) + vec2(cmBay * 7.0, cf ? 50.0 : 0.0);
    float r1 = lmH(pid), r2 = lmH(pid + 7.3), r3 = lmH(pid + 3.1);
    float aa = 1.0 - smoothstep(0.3, 1.0, max(gw.x, gw.y));
    float bw = 0.06 * 0.65;
${GEO_ON ? '' : `    float bar = max(cmGrid(gu.x, cellS.x, bw, px.x), cmGrid(gu.y, cellS.y, bw * 1.15, px.y));
    if (cap) {
      vec2 tq = gu / vec2(5.0, 7.0);
      bar = max(bar, cmGrid(tq.x + tq.y, 1.0, bw / 5.0, max(px.x / 5.0, px.y / 7.0)));
    } else bar = max(bar, cmGrid(gu.x, 10.0, bw * 2.0, px.x));
`}    vec3 rv = vec3(dot(-gV, lmTg), dot(-gV, lmBt), max(ndv, 0.12));
    vec2 par = rv.xy / rv.z;
${GEO_ON ? F2_GLASS : `    float low = exp(-max(P.y, 0.0) / (cf ? 26.0 : 14.0));
    vec3 inner = cmLamp(0.3 + 0.5 * lmN(P.xz * 0.05)) * low * (0.25 + 1.2 * cmPool(P));
    vec3 outC; float a;
    if (gl_FrontFacing) {
      vec2 tl = (vec2(r1, r2) - 0.5) * 0.03 * 0.8 * aa + (fract(gg) - 0.5) * 0.012 * aa;
      vec3 nW = inverseTransformDirection(normalize(lmN0 + lmTg * tl.x + lmBt * tl.y), viewMatrix);
      vec3 R = reflect(V, nW);
      float fr = pow(1.0 - ndv, 3.0);
      vec3 refl = cmEnv(R) * 0.7 * (0.7 + 1.5 * fr);
      // The lit arches standing off the glass mirror in it as narrow bands.
      if (!cap) {
        float rx = clamp(-par.x, -3.0, 3.0) + tl.x * 3.0;
        float hit = gu.x + rx * 2.2;
        float dA = abs(mod(hit + 5.0, 10.0) - 5.0);
        float soft = 0.15 + px.x + abs(rx) * 0.12;
        float mir = 1.0 - smoothstep(0.5 - soft, 0.5 + soft, dA);
        float g = (exp(-max(P.y, 0.0) / 22.0) + 0.12) * (0.5 + 0.8 * lmH(vec2(floor(hit / 10.0 + 0.5) + cmBay, 1.0)));
        refl += vec3(1.0, 0.94, 0.86) * g * 0.1 * mir * 0.7 * (0.5 + fr);
      }
      refl *= vec3(0.7, 0.95, 1.0) * (1.0 + (r3 - 0.5) * 0.35 * 0.8 * aa);
      float cover = clamp(mix(0.1, 0.45, smoothstep(0.0, 0.7, fr)) + (r1 - 0.5) * 0.05 * aa, 0.05, 0.95);
      // Flanks of the deep members behind the glass catch the light inside.
      vec2 sh = clamp(par, -3.0, 3.0) * 0.28;
      float flank = max(cmGrid(gu.x + sh.x * 0.5, cellS.x, bw + abs(sh.x) * 0.5, px.x), cmGrid(gu.y + sh.y * 0.5, cellS.y, bw * 1.15 + abs(sh.y) * 0.5, px.y));
      flank = max(flank - bar, 0.0) * aa;
      vec3 pane = refl + inner * 0.004;
      pane = mix(pane, inner * 0.1 * 0.8 + vec3(0.006, 0.008, 0.01), flank);
      float pa = mix(cover, 0.85, flank);
      vec3 capC = vec3(0.005, 0.007, 0.009) + refl * 0.2;
      outC = mix(pane, capC, bar);
      a = mix(pa, 0.85, bar);
    } else {
      vec3 memC = inner * 0.14 * 1.2 + vec3(0.01, 0.014, 0.02);
      outC = mix(inner * 0.008 + vec3(0.004, 0.008, 0.012), memC, bar);
      a = mix(0.25, 0.8, bar);
    }
`}
    diffuseColor.a = a;
    cmAdd = cmScene(outC) / max(a, 0.05);
    cmKeep = 0.0;
    totalEmissiveRadiance = vec3(0.0);
  } else if (lmU0.z > 1.5) discard;`;

// ---------------------------------------------------------------- interior
export const CM_LEAF_U = { ...U, uCmHall: hallTex };

let loading: Promise<boolean> | undefined;
/** Lets tests build the night geometry without an atlas. */
export const cmForce = { build: false };
/** Load the pre-lit interior once. Without it the original interior stays in use. */
export function loadCmHall(): Promise<boolean> {
  if (cmForce.build) return Promise.resolve(true);
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/flower-dome-cloud-forest/cm-hall.webp');
      if (!buf) return false;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new THREE.Texture(img);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
      hallTex.value = t; cmState.value.x = 1;
      return true;
    } catch (e) { console.warn('flower-dome-cloud-forest: baked interior unavailable', e); return false; }
  })());
}

/** Markers in lmInfo.y for night-layer vertices. */
export const CM_CARD = 1000, CM_FIXED = 2000;

export const CM_LEAF_VPARS = DECL + (GEO_ON ? CL_VARYING + F2_VPARS : '') + GATE;
export const CM_LEAF_VERT = /* glsl */`
  bool on = cmOn();
  ${GEO_ON ? 'vClC = transformed.xz;' : ''}
  ${GEO_ON ? F2_VERT : ''}if (lmInfo.y > 500.0) {
    if (!on) transformed = vec3(0.0, -50.0, 0.0);
    else if (lmInfo.y < 1500.0) {
      // Upright card turning about its own axis to face the camera.
      float o = lmInfo.y - ${CM_CARD}.0;
      vec2 c = vec2(transformed.x - o, transformed.z);
      vec2 d = normalize((cameraPosition - CM_O).xz - c + 1e-4);
      transformed.xz = c + vec2(d.y, -d.x) * o;
      ${GEO_ON ? 'vClC = c;' : ''}
    }
  } else if (on) transformed = vec3(0.0, -50.0, 0.0);`;

export const CM_LEAF_PARS = DECL + 'uniform sampler2D uCmHall;\n' + COMMON + HALL + (GEO_ON ? CL_COMMON : '') + /* glsl */`
vec3 cmGrade(vec3 c) {
  c = pow(max(c, 0.0) / 0.1, vec3(1.15)) * 0.1;
  c *= mix(vec3(1.0), vec3(1.08, 1.0, 0.86), 0.5);
  c = max(mix(vec3(cmLum(c)), c, 0.95), 0.0);
  return c * mix(vec3(1.0), vec3(0.7, 0.95, 1.0) * 1.1, 0.1);
}
` + (GEO_ON ? F2_LEAF : '');

/** Modes: 6 card, 7 mountain, 8 walkway, 9 floor, 11 lamp, 12 arch foot. */
export const CM_LEAF_CODE = /* glsl */`
  int cmMode = int(lmU0.w + 0.5);
  if (cmMode >= 6) {
    vec3 P = vLmWorld - CM_O;
    vec3 col = vec3(0.0);
    if (cmMode <= 7) {
      vec2 gx = dFdx(vLmUv)${GEO_ON ? ' * 0.8' : ''}, gy = dFdy(vLmUv)${GEO_ON ? ' * 0.8' : ''};
      vec4 tx = textureGrad(uCmHall, vLmUv, gx, gy);
      float lod = max(0.0, log2(max(length(gx), length(gy)) * ${CM_ATLAS}.0));
      if (tx.a * (1.0 + lod * 0.22) < 0.45) discard;
      ${GEO_ON ? 'col = clHall(cmMode, tx, vLmUv, lod, P, vLmColor.rgb, vLmInfo.z, lmWorldN, normalize(cameraPosition - vLmWorld));' : `col = cmGrade(tx.rgb * ${CM_RANGE.toFixed(1)} * vLmColor.rgb * vLmInfo.z * 1.9 * (cmMode == 7 ? 1.1 : 1.0));`}
    } else if (cmMode == 8) {
      // Walkway: vLmUv.x along, vLmUv.y across; vLmInfo.z = 0 fascia, 1 soffit, 2 rail.
      float k = vLmInfo.z, px = max(fwidth(vLmUv.x), 1e-3);
      float dots = cmGrid(vLmUv.x, 2.5, 0.15, px);
      vec3 lamp = cmLamp(0.55);
      if (k < 0.5) col = lamp * (0.12 + 0.2 * vLmUv.y) + lamp * dots * 0.6;
      else if (k < 1.5) col = lamp * 0.025 + vec3(0.006, 0.008, 0.01);
      else col = lamp * 0.22;
      col *= 1.2;
    } else if (cmMode == 9) {
      float n = lmN(P.xz * 1.7) * 0.5 + lmN(P.xz * 6.0) * 0.5;
      col = (cmLamp(0.5) * vec3(0.8, 0.85, 0.6) * (0.012 + 0.07 * cmPool(P)) * (0.5 + n) + vec3(0.004, 0.006, 0.008)) * 0.6;${GEO_ON ? CL_FLOOR_CODE : ''}
    } else if (cmMode == 11) {
      vec2 q = vLmUv * 2.0 - 1.0; float r = dot(q, q);
      if (r > 1.0) discard;
      col = mix(cmLamp(0.8), vec3(1.0, 0.95, 0.88), 1.0 - r) * vLmInfo.z;${GEO_ON ? F2_LEAF_CODE : ''}
    } else {
      // Arch foot over the hidden passage: vLmInfo.z = metres from the foot.
      float id = floor((vLmUv.x + 4.0) / 16.0), face = mod(id, 8.0), d = vLmInfo.z;
      float across = clamp((vLmUv.x - id * 16.0) / 2.0, 0.0, 1.0);
      float g = exp(-d / 26.0) + 0.9 * exp(-d / 10.0);
      float bq = (across - 0.25) / (0.4 + d * 0.012);
      float f = face < 0.5 ? 1.1 : face < 1.5 ? 0.38 + exp(-bq * bq) : face < 2.5 ? 0.3 + 0.55 * exp(-bq * bq) : 0.3;
      f = mix(0.75, f, 1.1);
      col = vec3(1.0, 0.94, 0.86) * (g * f + 0.1 * (0.6 + 0.6 * f)) * 1.15 * 0.5 + vec3(0.02, 0.024, 0.032);
    }
    diffuseColor.rgb = vec3(0.0);
    totalEmissiveRadiance = vec3(0.0);
    cmAdd = cmScene(col);
    cmKeep = 0.0;
  }`;
