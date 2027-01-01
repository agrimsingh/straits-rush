// Generated photographic surfaces and daylight shaping, looked up in the landmark's own frame.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { FRAME, POD, T2 } from './plan';

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
export const photoUniforms = { uPTex: { value: blank as THREE.Texture }, uPOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Geometry never depends on it; without it the drawn surfaces are used. */
export function loadPhoto(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/uob-plaza/photo.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas crosses from the build worker and lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'uob-plaza-photo';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 16; t.needsUpdate = true;
      photoUniforms.uPTex.value = t; photoUniforms.uPOn.value = 1;
    } catch (e) { console.warn('uob-plaza photo atlas unavailable', e); }
  })());
}


const g = (v: number) => v.toFixed(3);
const rect = (x: number, y: number, w: number, h: number) => `vec4(${[x, y, w, h].map((v) => (v / 2048).toFixed(5)).join(', ')})`;
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);

export const PHOTO_PARS = /* glsl */`
uniform sampler2D uPTex;
uniform float uPOn;
// share of the registered facade photograph, strength of joints and courses, glass gain, spread between windows
const vec4 P_LOOK = vec4(0.4, 1.0, 0.42, 0.5);
// stone tint and strength of facet separation
const vec4 P_TINT = vec4(0.86, 0.87, 0.92, 0.6);
// shade under the podium, room gain, frost gain, reflection share
const vec4 P_GAIN = vec4(0.8, 0.26, 0.2, 0.15);
// depth added around openings, weathering
const float P_DEPTH = 0.3, P_WEAR = 0.15;
// glass tint and saturation
const vec4 P_GLASS = vec4(0.95, 1.03, 1.08, 0.8);
vec3 pAdd = vec3(0.0);
float pKeep = 1.0, pSpec = 1.0, pShade = 1.0, pOn = 0.0, pGlass = 0.0;
const vec4 P_FAC = ${rect(32, 0, 960, 1024)}, P_LOBBY = ${rect(1024, 0, 1024, 576)}, P_REFL = ${rect(1024, 576, 1024, 448)},
  P_HALL = ${rect(0, 1024, 1024, 576)}, P_STONE = ${rect(1024, 1024, 512, 512)}, P_WIN = ${rect(1536, 1024, 512, 512)}, P_FROST = ${rect(0, 1600, 1024, 448)};
const vec3 P_FSTONE = vec3(0.43, 0.43, 0.435), P_FGLASS = vec3(0.116, 0.141, 0.165), P_SM = vec3(0.488, 0.5, 0.496), P_WM = vec3(0.168, 0.222, 0.278), P_RM = vec3(0.305, 0.358, 0.4), P_FRM = vec3(0.332, 0.438, 0.465);
vec3 pTex(vec4 r, vec2 t, vec2 fw) {
  vec2 m = 3.0 / (r.zw * 2048.0), d = clamp(fw * r.zw, 0.0, 0.02);
  return textureGrad(uPTex, r.xy + clamp(t, m, 1.0 - m) * r.zw, vec2(d.x, 0.0), vec2(0.0, d.y)).rgb;
}
float pFold(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
// uv in tiles, v up
vec3 pTile(vec4 r, vec2 uv, vec2 fw) { return pTex(r, fract(vec2(uv.x, -uv.y)), fw); }
vec3 pOnce(vec4 r, vec2 uv, vec2 fw) { return pTex(r, vec2(pFold(uv.x), 1.0 - clamp(uv.y, 0.0, 1.0)), fw); }
vec3 pEase(vec3 c) { return 0.06 * pow(max(c, vec3(0.0)) / 0.06, vec3(0.92)); }
float pL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 pSat(vec3 c, float s) { return max(mix(vec3(pL(c)), c, s), vec3(0.0)); }
vec2 pRot(vec2 d) { return vec2(d.x * ${C} + d.y * ${S}, -d.x * ${S} + d.y * ${C}); }
vec2 pLoc(vec2 w) { return pRot(w - vec2(${g(FRAME.origin[0])}, ${g(FRAME.origin[2])})); }
// metres along a wall, growing to the viewer's right
float pAlong(vec2 lp, vec2 n) { return dot(lp, vec2(n.y, -n.x)); }
float pCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
// Tall granite panels with a joint grid, after commons-69886432. p in metres, jc panel size.
vec3 pStone(vec2 p, vec2 jc, vec2 fw) {
  vec2 jg = p / jc, jw = fw / jc, s = jc * vec2(4.0, 5.0);
  vec3 t = clamp(pow(max(pTile(P_STONE, p / s, fw / s) / P_SM, vec3(0.05)), vec3(1.2)), 0.5, 1.4);
  float j = max(pCov(jg.x, -0.025 / jc.x, 0.025 / jc.x, jw.x), pCov(jg.y, -0.025 / jc.y, 0.025 / jc.y, jw.y));
  float near = 1.0 - smoothstep(0.25, 0.7, max(jw.x, jw.y));
  float pv = (lmH(floor(jg) + 17.0) - 0.5) * near;
  float macro = lmN(p * vec2(0.06, 0.025) + 3.0) - 0.5;
  float runs = smoothstep(0.5, 0.85, lmN(vec2(p.x * 1.3, p.y * 0.12)) * 0.6 + lmN(vec2(p.x * 4.0, p.y * 0.4)) * 0.4) * (1.0 - smoothstep(0.2, 0.6, fw.x));
  return t * (1.0 - 0.42 * j * P_LOOK.y) * (1.0 + pv * 0.1 * P_LOOK.y + macro * (0.1 + 0.2 * P_WEAR)) * mix(vec3(1.0), vec3(0.8, 0.78, 0.75), clamp(runs * P_WEAR, 0.0, 1.0));
}
// Reflected riverside, laid across a wall so neighbouring panes agree.
vec3 pRefl(vec2 p, vec3 ray, vec2 fw, float blur) {
  vec2 uv = vec2(p.x / 70.0 + atan(ray.z, ray.x) * 0.8, 0.3 + p.y / 90.0 + ray.y * 0.5);
  return pOnce(P_REFL, uv, fw / 70.0 + blur);
}
// Shade beneath the podium and toward the street.
float pForm(vec2 lp, float y, float ny) {
  float k = ny < -0.5 ? 1.0 - 0.85 * P_GAIN.x : 1.0;
  float inPod = min(min(lp.x - ${g(POD.x0)}, ${g(POD.x1)} - lp.x), min(lp.y - ${g(POD.z0)}, ${g(POD.z1)} - lp.y));
  if (y < ${g(POD.soffit - 0.15)} && inPod > -0.5) k *= 1.0 - P_GAIN.x * (0.3 + 0.5 * smoothstep(0.5, 6.0, inPod));
  // shadow line under the podium's cornice
  if (inPod > -1.0 && y > 18.5 && y < ${g(POD.top - 0.3)}) k *= 1.0 - 0.35 * P_DEPTH * smoothstep(19.6, ${g(POD.top - 0.3)}, y);
  return k;
}
// Interior photograph behind street glazing, with a little parallax.
vec3 pRoom(vec2 lp, float y, vec2 n, vec3 ray, vec2 fw) {
  bool hall = lp.x > 50.0 && lp.x < 88.5 && lp.y > -22.0;
  vec2 c = hall ? vec2(72.0, 5.0) : lp.x > 60.0 ? vec2(${g(T2[0])}, ${g(T2[1])}) : vec2(0.0);
  vec2 r = pRot(ray.xz);
  float into = max(-dot(r, n), 0.25);
  vec2 off = clamp(vec2(pAlong(r, n), ray.y) / into, vec2(-1.5), vec2(1.5)) * 1.2;
  vec2 p = vec2(pAlong(lp - c, n), y) + off;
  vec2 s = hall ? vec2(24.0, 12.0) : vec2(20.0, 11.0);
  vec2 uv = vec2(p.x / s.x + 0.5, (p.y - 0.3) / s.y);
  vec3 rm = hall ? pOnce(P_HALL, uv, fw / s) * 1.3 : pOnce(P_LOBBY, uv, fw / s);
  vec3 rf = pRefl(p * 2.0, ray, fw * 2.0, 0.004) * 0.4;
  return mix(rm, rf, P_GAIN.w * 0.7) * vec3(0.92, 1.04, 1.02) * P_GAIN.y;
}
`;

export const PHOTO_POST = /* glsl */`
if (uPOn > 0.5 && uLmNight < 0.99) {
  float day = 1.0 - uLmNight, disp = lmDisplay();
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0, form = pForm(lp, y, lmWorldN.y);
  vec3 ray = normalize(vLmWorld - cameraPosition);
  bool jamb = lmU0.y > 0.5;
  bool stoneF = t0.y < 0.2 && t4.x < 0.5;
  bool open = fill.y > 0.1;
  vec2 hi = lo + fill;
  vec2 mf = vec2(f.x < lo.x ? f.x / lo.x * 0.2 : f.x < hi.x ? 0.2 + (f.x - lo.x) / max(fill.x, 1e-3) * 0.6 : 0.8 + (f.x - hi.x) / max(1.0 - hi.x, 1e-3) * 0.2,
                 f.y < lo.y ? f.y / lo.y * 0.3 : f.y < hi.y ? 0.3 + (f.y - lo.y) / max(fill.y, 1e-3) * 0.44 : 0.74 + (f.y - hi.y) / max(1.0 - hi.y, 1e-3) * 0.26);
  // shift whole rows so the tile does not repeat
  vec2 fc = mod(id + vec2(floor(lmH(vec2(id.y, side)) * 6.0), floor(lmH(vec2(floor(id.y / 4.0), side + 2.0)) * 4.0)), vec2(6.0, 4.0));
  vec2 ft = (fc + mf) / vec2(6.0, 4.0);
  vec3 fp = pTex(P_FAC, vec2(ft.x, 1.0 - ft.y), w / vec2(6.0, 4.0));
  float far = smoothstep(0.2, 0.6, max(w.x, w.y));
  float plate = stoneF && open && !jamb ? P_LOOK.x * (1.0 - far) : 0.0;
  vec2 wq = vec2(pAlong(lp, n), y);

  if (stoneF) {
    vec3 base = vLmColor.rgb * P_TINT.rgb;
    vec3 st;
    if (jamb) st = base * (lmWorldN.y < -0.5 ? 0.45 : 0.75) * (1.0 - 0.2 * P_DEPTH);
    else {
      vec2 jc = vec2(cell.x / max(floor(cell.x / 1.0 + 0.5), 2.0), cell.y / max(floor(cell.y / 2.0 + 0.5), 2.0));
      st = base * pStone(uv - lo * cell, jc, fw);
      st = mix(st, base * clamp(fp / P_FSTONE, 0.35, 1.5), plate);
      if (open) {
        // grey granite courses along sill and head
        float bh = 0.42 / cell.y;
        float course = max(fCov(g.y, lo.y - bh, lo.y, w.y), fCov(g.y, hi.y, hi.y + bh, w.y));
        st *= 1.0 - 0.3 * course * P_LOOK.y * (1.0 - 0.6 * plate);
        // a shaded surround and rain runs under the sill
        vec2 e = 0.16 * P_DEPTH / cell;
        float sur = fCov(g.x, lo.x - e.x, hi.x + e.x, w.x) * fCov(g.y, lo.y - e.y * 0.6, hi.y + e.y * 1.4, w.y);
        st *= 1.0 - 0.4 * sur * P_DEPTH;
        float under = fract(lo.y - g.y) * cell.y;
        float wk = lmH(vec2(id.x, floor(g.y - lo.y)) + side + 41.0);
        float runs = smoothstep(0.4, 0.8, uRuns(uv + side)) * exp(-under / (0.6 + 1.6 * wk)) * gx * (1.0 - far);
        st *= 1.0 - 0.4 * clamp(runs * P_WEAR, 0.0, 1.0);
      }
      st = mix(st, reveal * P_TINT.rgb * 1.1, cov);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, st, day);
    lmScanMask *= 1.0 - day;
  }
  // glass: calm panes that share one reflection across the wall
  vec3 det = fp / P_FGLASS;
  if (!(stoneF && open)) {
    vec2 wc = floor(vec2(lmH(grp + 31.0), lmH(grp + 12.0)) * 4.0);
    vec2 wt = (wc + 0.1 + 0.8 * vec2(pf.x, 1.0 - pf.y)) / 4.0;
    det = mix(vec3(1.0), pTex(P_WIN, wt, fw / pane / 4.0) / P_WM, 0.5);
  }
  det = mix(clamp(1.0 + (det - 1.0) * P_LOOK.w, 0.4, 2.0), vec3(1.0), far);
  vec3 rf = pRefl(wq + (r1 - 0.5) * 1.5, ray, fw, 0.003) / P_RM;
  vec3 gl2 = P_FGLASS * mix(det, clamp(rf, 0.5, 1.8), P_GAIN.w);
  gl2 = pSat(gl2, P_GLASS.w) * P_GLASS.rgb;
  gl2 *= 1.0 + (r3 - 0.5) * 0.5 * P_LOOK.w * aa;
  gl2 *= mix(0.85, 1.15, pf.y * aa + 0.5 * (1.0 - aa));
  // shade cast by the head of the opening
  float head = 1.0 - pf.y;
  gl2 *= mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.2 + 0.25 * P_DEPTH, head)), aa * (open && stoneF ? 1.0 : 0.3));
  gl2 *= P_LOOK.z;
  if (t4.x > 0.5) gl2 = pRoom(lp, y, n, ray, fw);
  float k = glassK * day;
  pAdd = pEase(gl2) * mix(1.0, form, 0.6) * k * disp;
  totalEmissiveRadiance *= 1.0 - k;
  pKeep = 1.0 - k; pSpec = 1.0 - k; pGlass = k;
  pShade = mix(1.0, form, day); pOn = day;
}
`;

export const PHOTO_REST = /* glsl */`
if (uPOn > 0.5 && uLmNight < 0.99) {
  float day = 1.0 - uLmNight, disp = lmDisplay();
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = hgt, form = pForm(lp, y, lmWorldN.y);
  vec3 ray = normalize(vLmWorld - cameraPosition);
  vec2 wq = vec2(pAlong(lp, n), y);
  if (kind > 0.5 && kind < 1.5 && t0.y < 0.2 && lmU0.y > 0.05) {
    vec3 st = diffuseColor.rgb * P_TINT.rgb;
    if (lmU0.z > 0.0 && wallK > 0.5) {
      st = vLmColor.rgb * P_TINT.rgb * pStone(wq, vec2(1.0, 2.0), qw);
      float course = fCov((y - 0.6) / 2.6, 0.0, 0.16, qw.y / 2.6) * step(1.0, y);
      st *= 1.0 - 0.3 * course * P_LOOK.y;
      st *= 1.0 - 0.25 * (1.0 - smoothstep(0.1, 1.0, y));
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, st, day);
    lmScanMask *= 1.0 - 0.8 * day;
  } else if (kind > 4.5 && kind < 5.5) {
    vec2 s = vec2(22.0, 10.0);
    vec3 fr = pOnce(P_FROST, vec2(wq.x / s.x, (y - 2.5) / s.y), qw / s);
    fr = mix(fr, pRefl(wq * 2.0, ray, qw * 2.0, 0.008) / P_RM * P_FRM, P_GAIN.w * 0.8);
    fr = mix(P_FRM, fr, 0.6);
    fr = pSat(fr, 0.7) * P_GAIN.z * mix(1.0, 0.7, smoothstep(8.0, 12.0, y));
    pAdd = pEase(fr) * mix(1.0, form, 0.5) * day * disp;
    totalEmissiveRadiance *= 1.0 - day;
    pKeep = 1.0 - day; pSpec = 1.0 - day;
  }
  if (kind < 1.5 || (kind > 3.5 && kind < 4.5)) { pShade = mix(1.0, form, day); pOn = day; }
}
`;

export const PHOTO_GLASS = /* glsl */`
if (uPOn > 0.5 && uLmNight < 0.99 && gl_FrontFacing) {
  float day = 1.0 - uLmNight;
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  vec3 ray = normalize(vLmWorld - cameraPosition);
  vec2 fw = max(fwidth(vLmUv), vec2(1e-3));
  vec3 rm = pRoom(lp, y, n, ray, fw) * mix(1.0, pForm(lp, y, 0.0), 0.5);
  diffuseColor.a = mix(diffuseColor.a, 1.0, day);
  pKeep = 1.0 - day; pSpec = 1.0 - day;
  totalEmissiveRadiance *= 1.0 - day;
  pAdd = pEase(rm) * day * lmDisplay();
}
`;

export const PHOTO_LIT = /* glsl */`
float pF = 1.0;
if (pOn > 0.0) {
#ifdef SR_LIT
  vec2 sunH = normalize(srSunDir.xz + 1e-4);
#else
  vec2 sunH = normalize(vec2(0.9, -0.3));
#endif
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float face = dot(normalize(wn.xz + 1e-4), sunH);
  pF = abs(wn.y) < 0.7 ? 1.0 + P_TINT.w * mix(-0.28, 0.12, smoothstep(-0.5, 0.8, face)) : 1.0;
  pF = mix(1.0, pF, pOn);
}
reflectedLight.directDiffuse *= pKeep * pShade * pF;
reflectedLight.indirectDiffuse *= pKeep * pShade * pF;
reflectedLight.directSpecular *= pSpec;
reflectedLight.indirectSpecular *= pSpec;
totalEmissiveRadiance += pAdd * mix(1.0, pF, 0.7 * pGlass);
`;

export const PHOTO_GLASS_LIT = /* glsl */`
reflectedLight.directDiffuse *= pKeep;
reflectedLight.indirectDiffuse *= pKeep;
reflectedLight.directSpecular *= pSpec;
reflectedLight.indirectSpecular *= pSpec * (pKeep > 0.99 ? mix(1.0, min(1.0 / max(diffuseColor.a, 0.1), 2.5), 0.6 * lmProbe * (1.0 - smoothstep(0.25, 0.4, roughnessFactor)) * (1.0 - smoothstep(0.3, 0.7, metalnessFactor))) : 1.0);
totalEmissiveRadiance += pAdd;
`;
