// Night light of the three towers, fitted to photographs and baked offline into one atlas of elevations.
// Each tower has four elevations in its own frame; walls, modelled shades and trim all read the same one.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { MR_ATLAS, MR_PARS } from './mbfc-relit';
import { F1, F2, F3, ORIGIN, T1, T3, type TowerFrame } from './layout';

/** Atlas layout: six panels across and two down, one per tower and face (north, east, south, west). */
const AW = 2048, AH = 2048, PW = 340, PH = 1024;
/** Metres each panel spans across and up. */
const SPAN = 64, RISE = 256;
/** Corner of each tower's panel box in its own frame. */
const BOX: [TowerFrame, number, number][] = [[F1, -6, -6], [F2, -10, -10], [F3, -2, -2]];

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

export const MN_UNIFORMS = { uMnTex: { value: blank as THREE.Texture } };

/** Brightness and contrast of the baked light, share of scene light left on the walls, light left in recesses and mip scale. */
const GAIN = 1.12, CONTRAST = 1.15, BODY = 0.1, RECESS = 0.5, MIP = 0.7;

function makeTex(img: ImageBitmap) {
  // A canvas lets the kit block-compress the atlas.
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.drawImage(img, 0, 0);
  img.close();
  const t = new THREE.CanvasTexture(c);
  t.name = 'mbfc-night';
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Geometry never depends on the atlas; without it the shared CBD night light stays. */
async function loadNight() {
  // The material lives on the main thread and keeps its own texture, also when a worker builds the towers.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead(MR_ATLAS);
    if (!buf) return;
    MN_UNIFORMS.uMnTex.value = makeTex(await createImageBitmap(new Blob([buf], { type: 'image/webp' })));
  } catch (e) { console.warn('mbfc night atlas unavailable', e); }
}
// Settles before the landmark builds, so the first frame and the texture packer see the atlas.
moduleLoad(loadNight());

const f = (v: number) => v.toFixed(4);
const frameOf = (F: TowerFrame) => {
  const o = F.at(0, 0), p = F.at(1, 0);
  return `vec4(${f(o[0] + ORIGIN[0])}, ${f(o[1] + ORIGIN[2])}, ${f(p[0] - o[0])}, ${f(p[1] - o[1])})`;
};

/** Shared by the opaque and glass materials. */
export const MN_COMMON = /* glsl */`
uniform sampler2D uMnTex;
float mnOn() { return textureSize(uMnTex, 0).x > 1 ? bayOn() : 0.0; }
// Even cool-white wash inside the Tower 1 crown, strongest low down and toward the peak.
vec3 mnCrown(vec3 p) {
  float h = max(p.y - ${f(T1.soffit + ORIGIN[1])}, 0.0);
  vec4 F = ${frameOf(F1)};
  vec2 d = p.xz - F.xy;
  vec2 q = vec2(d.x * F.z + d.y * F.w, -d.x * F.w + d.y * F.z);
  float bay = floor(q.x / 8.0) + floor(q.y / 8.0) * 7.0;
  float k = 0.7 + 0.5 * lmH(vec2(bay, 5.0));
  float wash = 0.55 + 0.6 * exp(-h / 14.0);
  return vec3(0.82, 0.9, 1.0) * wash * k;
}
`;

export const MN_PARS = /* glsl */`
vec3 mnE = vec3(0.0);
float mnK = 0.0;
vec3 mnDx = vec3(0.0), mnDy = vec3(0.0);
vec2 mnLoc(vec4 F, vec2 d) { return vec2(d.x * F.z + d.y * F.w, -d.x * F.w + d.y * F.z); }
// Display-referred linear colour to scene radiance.
vec3 mnScene(vec3 c) {
  vec3 y = max(c, 0.0);
  vec3 hi = max(y - 0.7, 0.0);
  y = min(y, 0.7) + 0.25 * (1.0 - exp(-hi / 0.25));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * (1.08 / 1.25) * lmDisplay();
}
${MR_PARS}// Tower whose box holds p, or -1.
int mnTower(vec3 p) {
  vec2 q = mnLoc(${frameOf(F1)}, p.xz - ${frameOf(F1)}.xy);
  if (q.x > -2.0 && q.x < 52.5 && q.y > -2.0 && q.y < 52.5) return 0;
  q = mnLoc(${frameOf(F2)}, p.xz - ${frameOf(F2)}.xy);
  if (q.x > -11.0 && q.x < 55.0 && q.y > -5.0 && q.y < 46.0) return 1;
  q = mnLoc(${frameOf(F3)}, p.xz - ${frameOf(F3)}.xy);
  if (q.x > -2.0 && q.x < 62.2 && q.y > -2.0 && q.y < 62.2) return 2;
  return -1;
}
// Light at p on a wall of tower tw facing n (world xz).
vec3 mnSample(int tw, vec3 p, vec2 n) {
  vec4 F = tw == 0 ? ${frameOf(F1)} : tw == 1 ? ${frameOf(F2)} : ${frameOf(F3)};
  vec2 o = tw == 0 ? vec2(${f(BOX[0][1])}, ${f(BOX[0][2])}) : tw == 1 ? vec2(${f(BOX[1][1])}, ${f(BOX[1][2])}) : vec2(${f(BOX[2][1])}, ${f(BOX[2][2])});
  vec2 q = mnLoc(F, p.xz - F.xy), ln = mnLoc(F, n);
  float y = p.y - ${f(ORIGIN[1])};
  // Axis along which u grows, seen from outside.
  vec2 ax; float face;
  if (abs(ln.x) > abs(ln.y) + 0.02) { face = ln.x > 0.0 ? 1.0 : 3.0; ax = vec2(0.0, ln.x > 0.0 ? -1.0 : 1.0); }
  else { face = ln.y < 0.0 ? 0.0 : 2.0; ax = vec2(ln.y < 0.0 ? -1.0 : 1.0, 0.0); }
  vec2 r = q - o;
  float u = dot(r, ax) + (ax.x + ax.y < 0.0 ? ${f(SPAN)} : 0.0);
  vec2 sc = vec2(1.0 / ${f(SPAN)}, -1.0 / ${f(RISE)});
  vec2 cellSz = vec2(${f(PW / AW)}, ${f(PH / AH)});
  float idx = float(tw) * 4.0 + face;
  vec2 at = vec2(mod(idx, 6.0), floor(idx / 6.0 + 0.01));
  vec2 t = vec2(u * sc.x, 1.0 + y * sc.y);
  vec2 pad = vec2(2.0 / ${f(PW)}, 2.0 / ${f(PH)});
  vec2 gx = vec2(dot(mnLoc(F, mnDx.xz), ax), mnDx.y) * sc * cellSz * ${f(MIP)};
  vec2 gy = vec2(dot(mnLoc(F, mnDy.xz), ax), mnDy.y) * sc * cellSz * ${f(MIP)};
  gx = clamp(gx, -0.01, 0.01); gy = clamp(gy, -0.01, 0.01);
  vec3 c = textureGrad(uMnTex, (at + clamp(t, pad, 1.0 - pad)) * cellSz, gx, gy).rgb;

  // Short returns where one volume steps out from another sit in shade.
  float rec = 0.0;
  if (tw == 0) {
    if (face == 3.0 && q.x > 4.0) rec = 1.0;
    if (face == 2.0 && q.x > 42.6) rec = 1.0;
    // core wall just beside the annex
    if (face == 0.0 && q.y > 3.0) rec = 0.6 * (1.0 - smoothstep(0.0, 3.0, (8.0 + 5.5 * clamp(y / 125.0, 0.0, 1.0)) - q.x)) * step(y, 126.0);
    if (face == 1.0 && q.x < 44.0) rec = 0.6 * (1.0 - smoothstep(0.0, 3.0, q.y - (42.5 - 4.5 * clamp(y / 127.0, 0.0, 1.0)))) * step(y, 127.0);
  } else if (tw == 1) {
    if (face == 1.0 && (q.y < 0.3 || q.y > 40.6)) rec = 1.0;
    if (face == 2.0 && q.x < 0.3) rec = 1.0;
    if (face == 0.0 && q.x < -2.0 && q.y > 2.0) rec = 1.0;
    if (face == 0.0 && q.y > -1.5) rec = 0.6 * (1.0 - smoothstep(0.0, 3.0, q.x - (47.0 - 10.0 * clamp(y / 201.0, 0.0, 1.0)))) * step(y, 201.0);
  } else {
    float k = clamp(y / 232.0, 0.0, 1.0);
    float eA = 50.0 - 8.5 * k, eB = ${f(T3.size)} - (50.0 - 9.0 * k);
    bool inside = q.x > 1.0 && q.y > 1.0 && q.x < ${f(T3.size - 1)} && q.y < ${f(T3.size - 1)};
    if (inside) {
      vec2 m = q.x > q.y ? q : q.yx;
      float dd = min(abs(m.x - eA), abs(m.y - eB));
      bool infill = abs(ln.x) > 0.99 || abs(ln.y) > 0.99;
      rec = infill ? 0.8 * (1.0 - smoothstep(0.3, 4.0, dd)) : 1.0;
    }
  }
  c *= mix(1.0, ${f(RECESS)}, rec);
  c = 0.18 * pow(c / 0.18, vec3(${f(CONTRAST)})) * ${f(GAIN)};
  return tw == 2 ? mrShore(mnScene(c), p) : mnScene(c);
}
`;

/** Runs before the facade code, in uniform control flow. */
export const MN_PRE = /* glsl */`
mnDx = dFdx(vLmWorld); mnDy = dFdy(vLmWorld);
`;

/** Replaces the office and crown light of a curtain wall. */
export const MN_WALL = /* glsl */`
mnK = mnOn();
if (mnK > 0.0) {
  mnE = mnSample(P0.y < 20.0 ? 0 : P0.y < 30.0 ? 1 : 2, vLmWorld, lmWorldN.xz);
}
`;

/** Other facade kinds. */
export const MN_KIND = /* glsl */`
if (mnOn() > 0.0) {
  if (kind == 8) bayE = mnCrown(vLmWorld) * (0.3 + 2.5 * P3.b);
  else if (kind == 3) bayE = mnCrown(vLmWorld) * (0.35 + 0.25 * mbCov(g.x, -0.06, 0.06, gf.x));
}
`;

/** Modelled shades, mullions, trim and blades on the towers. */
export const MN_TRIM = /* glsl */`
if (mbOn < 0.5 && lmU0.x > 1.5 && lmU0.x < 2.5 && vLmWorld.y > ${f(ORIGIN[1] + 9.6)} && mnOn() > 0.0) {
  int tw = mnTower(vLmWorld);
  if (tw >= 0) {
    vec4 F = tw == 0 ? ${frameOf(F1)} : tw == 1 ? ${frameOf(F2)} : ${frameOf(F3)};
    vec2 q = mnLoc(F, vLmWorld.xz - F.xy), toCam = mnLoc(F, cameraPosition.xz - vLmWorld.xz);
    vec2 ln = mnLoc(F, lmWorldN.xz);
    float gain = 1.0;
    if (lmU0.y > 0.5) {
      // A member's u is its position along the wall, which gives the wall's direction.
      float best = 1e9; vec2 dir = vec2(1.0, 0.0);
      for (int i = 0; i < 8; i++) {
        vec2 d = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : i == 3 ? vec2(0.0, -1.0)
          : i == 4 ? vec2(-0.9767, -0.2143) : i == 5 ? vec2(0.9767, 0.2143) : i == 6 ? vec2(0.7071, -0.7071) : vec2(-0.7071, 0.7071);
        float e = abs(dot(q, d) - vLmUv.x);
        if (e < best) { best = e; dir = d; }
      }
      if (best < 1.5) ln = vec2(-dir.y, dir.x);
      else if (dot(ln, ln) < 0.25) ln = toCam;
      if (lmU0.z > 0.5) gain = 0.6;
    } else {
      // Free-standing trim and blades take the light of the face the camera sees.
      ln = toCam;
    }
    vec2 n = vec2(ln.x * F.z - ln.y * F.w, ln.x * F.w + ln.y * F.z);
    mnK = mnOn();
    mnE = mnSample(tw, vLmWorld, normalize(n)) * gain;
  }
}
`;

export const MN_LIT = /* glsl */`
if (mnK > 0.0) {
  float mk = mix(1.0, ${f(BODY)}, mnK);
  reflectedLight.directDiffuse *= mk; reflectedLight.indirectDiffuse *= mk;
  reflectedLight.directSpecular *= mk; reflectedLight.indirectSpecular *= mk;
  totalEmissiveRadiance = mix(totalEmissiveRadiance, mnE * uLmGlow, mnK);
}
`;
