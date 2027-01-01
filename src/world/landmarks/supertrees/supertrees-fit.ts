// Night look of the Supertrees fitted to photographs. The trunk carries a wrapped image of floodlit planting whose tones
// follow measurements from several night photos; cones, ribs, branches and lamps take their measured colours and levels.
// Geometry is untouched, so the bake stays valid. By day, or without the image, the original look is used.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { rng } from '../_kit/kit';
import { SHAPES } from './shape';
import { SITES } from './sites';

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;

const f = (v: number) => v.toFixed(3);
/** Reviewed settings. */
const TRUNK = 1.2, TRUNK_TINT = 0.05, CONE_WHITE = 0.55, BRANCH = 1.1, BRANCH_TINT = 0.2;
const LAMPS = 0.1, TRUNK_LAMPS = 0.03, WRAP = 0.65;

/** Per tree: x rotation of the frame, y top of the planting, z columns, w rib pairs. */
const frame = SITES.map((t) => new THREE.Vector4(rng(t.id)() * Math.PI * 2, SHAPES[t.h].plant, t.h >= 42 ? 24 : 16, t.h >= 42 ? 16 : 12));
/** Per tree: x cladding radius at the waist, y base of the cone, z height of the cone, w radius of the dish. */
const size = SITES.map((t) => {
  const s = SHAPES[t.h], top = s.dishY - 0.5, base = Math.max(s.plant - 1.5, top - s.dishR * 1.55);
  return new THREE.Vector4(s.r + (t.h >= 42 ? 0.4 : 0.3 + 0.1 * s.r), base, top - base, s.dishR);
});

export const fitUniforms = {
  uSfTex: { value: blank as THREE.Texture }, uSfOn: { value: 0 },
  uSfFrame: { value: frame }, uSfSize: { value: size },
};

let loading: Promise<void> | undefined;
/** Load the trunk image once. Geometry never depends on it. */
export function loadFit(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/supertrees/supertrees-fit-trunk.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas lets the kit block-compress the image.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'supertrees-fit-trunk';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      fitUniforms.uSfTex.value = t;
      fitUniforms.uSfOn.value = 1;
    } catch (e) { console.warn('supertrees: night image unavailable', e); }
  })());
}

export const FIT_PARS = /* glsl */`
uniform sampler2D uSfTex;
uniform float uSfOn;
uniform vec4 uSfFrame[18];
uniform vec4 uSfSize[18];
vec3 sfC = vec3(0.0);
float sfK = 0.0, sfKeep = 0.0;

// Display-referred linear colour to scene radiance, inverting the response measured in the grove at night.
vec3 sfScene(vec3 c) {
  vec3 y = max(c, 0.0);
  y = mix(y * 0.95, 0.57 + 0.25 * (1.0 - exp(-(y - 0.6) / 0.4)), step(0.6, y));
  vec3 x = 0.7875 * pow(y / (0.8438 - y), vec3(0.5695));
  #ifdef SR_LIT
  if (srBound) return x / max(srExposure, 0.5);
  #endif
  return x * 0.6;
}
// Show colours as photographed, in the order of the shared palette.
vec3 sfPal(float i) {
  i = mod(i, 6.0);
  if (i < 0.5) return vec3(0.50, 0.36, 1.00);
  if (i < 1.5) return vec3(0.30, 0.52, 1.00);
  if (i < 2.5) return vec3(1.00, 0.30, 0.55);
  if (i < 3.5) return vec3(0.25, 0.80, 0.90);
  if (i < 4.5) return vec3(1.00, 0.55, 0.30);
  return vec3(0.25, 0.35, 1.00);
}
void sfShow(float id, float t, out vec3 a, out vec3 b, out float live) {
  float T = t / 14.0, k = floor(T), f = smoothstep(0.78, 1.0, fract(T));
  float s0 = mod(k, 2.0) < 0.5 ? 1.0 : 2.0, s1 = 3.0 - s0;
  a = mix(sfPal(k + stMix(k, id)), sfPal(k + 1.0 + stMix(k + 1.0, id)), f);
  b = mix(sfPal(k + s0 + stMix(k, id) * 2.0), sfPal(k + 1.0 + s1 + stMix(k + 1.0, id) * 2.0), f);
  a = mix(a, uLmShow.rgb, uLmShow.a); b = mix(b, uLmShow.rgb, uLmShow.a);
  // The mixed scenes carry the point lamps of the show.
  live = mix(step(1.5, mod(k, 4.0)), step(1.5, mod(k + 1.0, 4.0)), f);
}
// Colour normalised to unit luminance, capped so that deep hues stay plausible.
vec3 sfNorm(vec3 c) { return c / max(dot(c, ST_LUM), 0.3); }
float sfLine(float x, float period, float h, float px) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period, e = max(h, px * 0.5);
  return mix(clamp(0.5 - (d - e) / max(px, 1e-4), 0.0, 1.0) * (h / e), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period));
}
`;

/** Runs inside the per-tree branch of look.ts, before the original night block. */
export const FIT_CODE = /* glsl */`
  float fk = uSfOn * smoothstep(0.0, 0.7, uLmNight);
  vec3 fdx = dFdx(vLmWorld), fdy = dFdy(vLmWorld);
  if (fk > 0.0 && role != 13 && role != 14 && role != 16) {
    int ti = int(clamp(id, 0.0, 17.0));
    vec4 F = uSfFrame[ti], S = uSfSize[ti];
    vec3 A, B; float live;
    sfShow(id, uLmTime, A, B, live);
    float tt = uLmTime, w = vLmInfo.y;
    bool silver = id > 14.5, big = tree.w > 4.0, obs = tree.z > 45.0;
    if (silver) { A = id > 16.5 ? vec3(0.25, 0.32, 1.0) : vec3(0.70, 0.06, 1.0); B = A; }
    // Turn around the trunk in the frame of the model, 0..1.
    float ang = atan(-rel.y, rel.x), r = max(length(rel), 0.05);
    float turn = fract((ang - (obs ? 0.0 : F.x)) / 6.2831853 + 1.0);
    float breathe = 0.93 + 0.07 * sin(tt * 0.9 + id * 1.7);
    float climb = stWave(tt * 0.3 - hy * 1.2 - id * 0.37) * live;
    vec3 nA = sfNorm(A), nB = sfNorm(B);
    // Steel of the lattice under white light: magenta.
    vec3 mauve = vec3(2.1, 0.5, 1.25);
    vec3 V = normalize(cameraPosition - vLmWorld);
    vec3 nW = gl_FrontFacing ? lmWorldN : -lmWorldN;
    sfK = fk;

    // Wrapped image of the planting: sixteen strips, one per bay between columns.
    float reps = F.z / 16.0;
    float hgt = 6.2831853 * S.x / reps * 0.65;
    vec2 tg = vec2(rel.y, -rel.x) / r;
    vec2 gu = vec2(reps / (6.2831853 * r), -1.0 / hgt);
    vec2 gx = vec2(dot(fdx.xz, tg), fdx.y) * gu, gy = vec2(dot(fdy.xz, tg), fdy.y) * gu;
    float turnC = fract((ang - F.x) / 6.2831853 + 1.0);
    // Columns stand half a bay in.
    vec2 q = vec2(turnC * reps - 0.5 / 16.0 + floor(id * 5.0) / 16.0, -yLoc / hgt + fract(id * 0.61));
    float facing = dot(rel / r, normalize(V.xz + 1e-4));

    if (leafy) {
      vec3 c = textureGrad(uSfTex, q, gx * 0.6, gy * 0.6).rgb;
      float l = dot(c, ST_LUM);
      // Mip filtering averages lit leaves with dark gaps; restore the measured spread.
      float lod = clamp(log2(max(max(length(gx * vec2(2048.0, 1024.0)), length(gy * vec2(2048.0, 1024.0))), 1.0)) / 4.0, 0.0, 1.0);
      float l2 = 0.3 * pow(l / 0.3, 1.0 + 0.7 * lod);
      c *= min(l2 / max(l, 1e-4), 4.0); l = l2;
      c = max(mix(vec3(l), c, 1.0 + 0.5 * lod), 0.0);
      if (role == 11) {
        // Cards thin out in the dark gaps, so the outline follows the lit clumps.
        float far = smoothstep(0.04, 0.2, px);
        if (fk > 0.5 && l < 0.008 * (1.0 - far)) discard;
        // Each clump is brighter underneath, where the uplight meets it, and keeps its own leaf detail.
        vec2 cell = fract(vLmUv * 4.0);
        float own = clamp(dot(diffuseColor.rgb, ST_LUM) / 0.12, 0.4, 1.8);
        float ch = lmH(vec2(floor(vLmInfo.z * 997.0), id));
        c *= mix(1.2, 0.8, 1.0 - cell.y) * mix(1.0, own, 0.35) * (0.8 + 0.5 * ch);
      } else if (role == 2) c = max(c, vec3(0.03, 0.035, 0.02)) * (0.8 + 0.6 * vLmUv.y);
      else c *= 0.9;
      // Fittings at the foot and again partway up; the light eases off above each.
      float y = max(yLoc, 0.0);
      float nL = big ? 8.0 : 5.0;
      float beam = 0.5 + 0.5 * cos((ang - 0.3) * nL);
      float lift = 0.8 + 0.75 * exp(-y / 4.5) * (0.4 + 1.2 * beam) + 0.35 * exp(-abs(y - F.y * 0.5) / 3.5);
      lift *= 0.7 + 0.6 * beam;
      // Broad pools of light from separate fittings, with dimmer stretches between them.
      vec2 ring = vec2(cos(ang), sin(ang)) * S.x;
      float pool = lmN(vec2(ring.x * 0.45 + ring.y * 0.3 + id * 7.0, y * 0.16 + ring.y * 0.2));
      lift *= mix(1.0, 0.45 + 1.25 * smoothstep(0.2, 0.8, pool), 0.8);
      // Leaves at the outline catch light from the fittings round the side.
      lift *= 0.75 + 0.9 * (1.0 - smoothstep(0.1, 0.9, facing));
      float neck = smoothstep(F.y - 5.0, F.y + 0.5, yLoc);
      c *= lift * ${f(TRUNK)} * (big ? 0.85 : 1.0) * breathe * (1.0 + 0.5 * climb);
      l = dot(c, ST_LUM);
      if (silver) {
        // Silver Garden: one saturated wash, brightest at the foot.
        float wash = 0.35 + 2.6 * exp(-y / 4.5) + 0.3 * neck;
        c = A * (0.04 + 2.6 * l) * wash * (0.7 + 0.5 * beam);
      } else {
        vec3 washC = mix(nA, nB, 0.25 * mod(id, 2.0));
        float tint = ${f(TRUNK_TINT)} + 0.1 * live + 0.3 * neck;
        c = mix(c, mix(washC, nA, neck) * l * 1.05, tint);
      }
      sfC = c;
    } else if (role == 3) {
      if (lmU0.y > 0.5) {
        // Bare neck of concrete: grazed by the fittings below the cone.
        float u = clamp((yLoc - F.y) / max(S.y - F.y, 1.0), 0.0, 1.0);
        float beam = pow(0.5 + 0.5 * cos(turn * 6.2831853 * F.w * 0.5), 2.0);
        float k = obs ? 0.05 + 0.25 * pr : 0.04 + 0.2 * u * u;
        sfC = mix(vec3(1.0, 0.95, 0.9), nA, 0.5) * k * (0.5 + beam) * (1.0 - 0.3 * dirt);
      } else {
        float u = obs ? clamp((pr - 0.4) / 0.5, 0.0, 1.0) : pr;
        float bay = turn * F.w, fb = fract(bay);
        float bayW = 6.2831853 * r / F.w;
        float courses = obs ? 5.0 : big ? 10.0 : 7.0;
        float H = obs ? 5.0 : S.z;
        float cy = u * courses, fc = fract(cy);
        // One fitting per bay at the foot of the cone; beams merge toward the rim.
        float across = 1.0 - abs(fb - 0.5) * 2.0;
        float beam = mix(0.45 + 0.75 * smoothstep(0.0, 0.9, across), 0.9 + 0.15 * across, smoothstep(0.0, 0.7, u));
        float vary = 0.88 + 0.24 * lmH(vec2(floor(bay), id));
        float rise = mix(0.19, 1.2, smoothstep(0.08, 0.63, u)) * (1.0 - 0.2 * smoothstep(0.8, 1.0, u));
        // Each course of panels catches light on its lower edge.
        float res = 1.0 - smoothstep(0.15, 0.5, px * courses / H);
        float course = mix(1.0, 1.12 - 0.25 * fc, res);
        float seam = max(sfLine(u * H, H / courses, 0.035, px), sfLine(bay * bayW * 2.0, bayW, 0.03, px) * 0.7);
        float k = 0.85 * rise * beam * vary * course * (1.0 - 0.55 * seam) * breathe * (1.0 + 0.25 * climb);
        if (pr > 0.995 && !obs) k = 0.4 * (0.6 + 0.4 * w);
        vec3 tintC = silver ? mix(A, vec3(1.0), 0.1) * 0.7 : mix(nA, vec3(1.0), clamp(${f(CONE_WHITE)} + 0.25 * (k - 0.5) - 0.15 * live, 0.0, 0.95));
        sfC = tintC * k * (obs ? 0.75 : 1.0) * (1.0 - 0.15 * dirt);
      }
    } else if (role == 4) {
      // Green ribs stand out against the lit cone.
      float form = 0.6 + 0.6 * clamp(0.5 - nW.y, 0.0, 1.0) + 0.3 * clamp(dot(nW, V), 0.0, 1.0);
      vec3 green = vec3(0.6, 1.35, 0.25);
      sfC = mix(green, nA * green, 0.15 + 0.5 * ${f(BRANCH_TINT)}) * (0.11 + 0.12 * pr) * form;
      if (silver) sfC = A * 0.25 * form;
    } else if (role == 5 || role == 7 || role == 12) {
      float form = 0.75 + 0.4 * clamp(dot(nW, V), 0.0, 1.0);
      if (pr < 0.01) {
        // Columns in the planting: crimson steel catching the uplight.
        vec3 c = textureGrad(uSfTex, q, gx * 6.0 + 0.002, gy * 6.0 + 0.002).rgb;
        float l = dot(c, ST_LUM);
        float y = max(yLoc, 0.0);
        // Planting wraps over the columns in places; what shows is slimmer than the modelled tube.
        float hide = ${f(WRAP)} * (1.0 - smoothstep(F.y - 4.0, F.y - 0.5, yLoc));
        if (fk > 0.5 && hide > 0.0) {
          vec3 cc = textureGrad(uSfTex, q + vec2(0.013, 0.0), gx * 2.0 + 0.001, gy * 2.0 + 0.001).rgb;
          float over = smoothstep(0.04, 0.16, dot(cc, ST_LUM)) + 0.5 * (lmN(vec2(turnC * 90.0, y * 1.3)) - 0.5);
          if (over > 1.0 - 0.7 * hide) discard;
          // Trim the edges of the tube: strips carry their width in uv.y, prisms turn away from the eye.
          float sc = 0.8 + 0.2 * tree.z / 37.0, cw = (big ? 0.26 : 0.17) * sc;
          float bay = fract(turnC * F.z) - 0.5;
          bool diag = abs(abs(bay) - 0.5) > 0.06;
          float trim = 0.22 * hide;
          if (diag) {
            float e = abs(vLmUv.y / (cw * 0.7) - 0.5);
            if (e > 0.5 - trim * 1.3) discard;
          } else if (abs(dot(nW, V)) < trim * 1.6) discard;
        }
        float k = (0.025 + 0.5 * l + 0.1 * exp(-y / 5.0));
        vec3 steel = vec3(2.4, 0.35, 0.7);
        sfC = silver ? A * (0.1 + 1.2 * l) * (0.4 + 1.8 * exp(-y / 4.5)) : mix(steel, nA, ${f(BRANCH_TINT)} * 0.7) * k * form;
      } else {
        float inner = exp(-pr * 2.2);
        float sector = 0.75 + 0.4 * (0.5 + 0.5 * cos(ang * 6.0 + id * 2.0));
        float ring = stWave(tt * 0.4 - pr * 1.2 - id * 0.21) * live;
        float k = (0.07 + 0.3 * inner + 0.1 * ring) * sector * form * ${f(BRANCH)} * breathe;
        k *= role == 12 ? 0.8 : role == 7 ? 0.9 : 1.0;
        k *= mix(1.0, 1.5, smoothstep(0.08, 0.4, px));
        bool hoop = role == 5 && w < 0.5;
        vec3 col = hoop ? vec3(1.0, 0.95, 1.0) : mix(mauve, nA, clamp(${f(BRANCH_TINT)} + 0.3 * inner + 0.2 * live, 0.0, 1.0));
        sfC = silver ? A * (0.16 + 0.5 * inner) * sector : col * k * (hoop ? 0.6 : w);
        float share = max(${f(LAMPS)}, 0.7 * live);
        if (role != 5) {
          vec3 cellP = vLmWorld / 2.4;
          float hh = lmH(floor(cellP.xz) + floor(cellP.y) * 7.0);
          float spot = (1.0 - smoothstep(0.1, 0.35, length(fract(cellP) - 0.5))) * step(1.0 - 0.45 * share, hh) * step(0.3, pr);
          sfC += mix(stLamp(fract(hh * 5.0), B) * spot * (1.6 + 1.5 * ring), nB * 0.05 * share, smoothstep(0.6, 1.6, px));
        }
      }
    } else if (role == 6) {
      float fit = mix(0.7, 0.4 + 0.9 * pow(0.5 + 0.5 * cos(vLmUv.x * 3.927), 3.0), 1.0 - smoothstep(0.2, 0.8, px));
      sfC = mix(vec3(1.0, 0.85, 0.75), nA, 0.6) * (0.35 + 0.3 * stWave(tt * 0.3 - pr * 4.0) * (0.3 + live)) * w * fit;
      sfKeep = 0.3;
    } else if (role == 8) {
      sfC = vec3(1.0, 0.6, 0.2) * 0.12 * w;
      sfKeep = 0.4;
    } else if (role == 9) {
      float hh = fract(floor((vLmUv.x + 5.0) / 10.0) * 0.618 + id * 0.37);
      bool onTrunk = vLmUv.y < 15.0;
      float share = onTrunk ? max(${f(TRUNK_LAMPS)}, 0.3 * live) : max(${f(LAMPS)}, 0.8 * live);
      if (silver) share *= 0.3;
      if (fk > 0.5 && hh > share) discard;
      float tw = smoothstep(0.3, 1.0, sin(tt * (1.1 + hh * 2.0) + hh * 40.0) * 0.5 + 0.5);
      float core = 1.0 - 0.7 * length(mod(vLmUv + 5.0, 10.0) - 5.0);
      vec3 lc = onTrunk ? mix(vec3(1.0, 0.85, 0.65), nB, ${f(TRUNK_TINT)}) : mix(mix(nA, vec3(1.0), 0.4), stLamp(fract(hh * 3.1), B), max(live, 0.8 * ${f(LAMPS)}));
      if (silver) lc = mix(A, vec3(1.0), 0.3);
      sfC = lc * (0.9 + 0.8 * tw) * w * core;
    } else if (role == 10) {
      sfC = nA * 0.03;
      sfKeep = 0.5;
    }
  }
`;

export const FIT_LIT = /* glsl */`
if (sfK > 0.0) {
  float keep = mix(1.0, sfKeep, sfK);
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - sfK) + sfScene(sfC) * sfK * uLmGlow;
}
`;
