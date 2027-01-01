import { extendUber } from '../_kit/kit';
import { BAY_PARS, BAY_TOWER_CODE, BAY_TOWER_LIT } from './baylook';
import { HULL_LIGHT_MINE, HULL_LIGHT_PARS, HULL_LIGHT_TOWER_PARS, HULL_LIGHT_VERTEX } from './hull-light';
import { ORIGIN } from './layout';
import { EV_PARS, evUniforms } from './mbs-ev';
import { RB_CODE, RB_LIT, RB_PARS, rbUniforms } from './mbs-fix';
import { RL_TOWER_CODE, RL_TOWER_PARS, rlTowerLit, rlUniforms } from './mbs-race-light';
import { RBL_PARS, rblTowerLit, rblUniforms } from './mbs-race-rebuild-lobbylook';
import { NL, nf } from './nightlook';
import { PHOTO_LIT, PHOTO_PARS, photoUniforms, TOWER_PHOTO, TOWER_PHOTO_PARS } from './photo';
import { SIDE_CODE, SIDE_KIND, SIDE_LIT, SIDE_PARS } from './sidegeo-look';
import { TP_CODE, TP_LIT, TP_MINE, TP_ALL, tpUniforms } from './towers-phys';
import { wqUniforms } from './win-rooms2';
import { NEAR_CODE, TOWER_CODE, TOWER_CODE2, TOWER_PARS } from './towerlook';

// Pattern ids, carried in the unused `shift` field of plain surfaces.
export const K = { west: 0, eastNear: 1, east: 2, hull: 3, end: 4, deck: 9, hall: 20, suite: 21, clad: 22, ext: 23, inside: 24, lamp: 25, fin: 26 };

// Overall night exposure for this landmark, tuned against the game renderer at 20:00.
const NIGHT_GAIN = 1.0;

export const uber = extendUber({
  id: 'mbs-facades',
  uniforms: { ...photoUniforms, ...tpUniforms, ...wqUniforms, ...rlUniforms, ...rbUniforms, ...rblUniforms, ...evUniforms },
  ...HULL_LIGHT_VERTEX,
  pars: /* glsl */`
float mbLine(float x, float hw, float w) { // coverage of a line of half width hw around integers of x
  return lmBand(fract(x + 0.5), 0.5, hw, w);
}
// Filtered periodic line that keeps its energy when subpixel.
float mbRep(float x, float hw, float w) {
  float w2 = max(w, 1e-4);
  return mix(mbLine(x, hw, w2), hw * 2.0, smoothstep(0.35, 0.9, w2));
}
// Parallax room. p in 0..1 inside the opening, r = ray (x, y, depth). Returns hit coords and face: 0 back, 1 ceiling, 2 floor, 3 side.
vec4 mbRoom(vec2 p, vec3 r, vec3 size) {
  vec3 o = vec3(p * size.xy, 0.0);
  vec3 d = vec3(r.x == 0.0 ? 1e-4 : r.x, r.y == 0.0 ? 1e-4 : r.y, max(r.z, 0.05));
  vec3 e = vec3(d.x > 0.0 ? size.x : 0.0, d.y > 0.0 ? size.y : 0.0, size.z);
  vec3 t = (e - o) / d;
  float tm = min(t.x, min(t.y, t.z));
  vec3 h = (o + d * tm) / size;
  float f = tm == t.z ? 0.0 : (tm == t.y ? (d.y > 0.0 ? 1.0 : 2.0) : 3.0);
  return vec4(h, f);
}
vec3 mbPost = vec3(1.0), mbFill = vec3(1.0);
float mbSpec = 1.0;
vec3 mbShow(vec3 c) { return mix(c, uLmShow.rgb, uLmShow.a); }
${BAY_PARS}${TOWER_PARS}${PHOTO_PARS}${TOWER_PHOTO_PARS}${RL_TOWER_PARS}${RBL_PARS}${TP_ALL}${SIDE_PARS}${HULL_LIGHT_PARS}${HULL_LIGHT_TOWER_PARS}${RB_PARS}${EV_PARS}
`,
  code: /* glsl */`
  int kind = int(t5.x + 0.5);
  vec2 uv = vLmUv;
  vec2 fw = max(vec2(length(vec2(dFdx(uv.x), dFdy(uv.x))), length(vec2(dFdx(uv.y), dFdy(uv.y)))), vec2(1e-4));
  float px = max(fw.x, fw.y);
  float night = 1.15 * smoothstep(0.05, 0.7, uLmNight) * uLmGlow * vLmInfo.y * ${NIGHT_GAIN.toFixed(2)};
  vec3 V = normalize(vViewPosition);
  float ndv = clamp(dot(V, lmN0), 0.0, 1.0);
  vec3 rv = vec3(dot(-V, lmTg), dot(-V, lmBt), max(ndv, 0.12));
  vec3 col = vLmColor.rgb;
  vec3 emit = vec3(0.0);
  vec3 dayEmit = vec3(0.0);
  float rough = t0.x, metal = t0.y;
  vec2 bump = vec2(0.0);
  float litK = 0.0, indoorK = 0.0, scanK = 1.0;
  vec3 indoorL = vec3(0.0);
  const float bay = 61.0 / 11.0;

${TOWER_CODE} else if (kind == 9) {
    // Drive strip: timber boards between stone borders with cross bands. uv = (along, across from the centre).
    float a = abs(uv.y);
    float stone = max(smoothstep(4.6 - fw.y, 4.6 + fw.y, a), mbRep(uv.x / 24.0, 0.035, fw.x / 24.0));
    vec2 bs = vec2(2.4, 0.16), g = uv / bs;
    g.x += lmH(vec2(floor(g.y), 1.0));
    vec2 f = fract(g), e = min(f, 1.0 - f) * bs;
    float k = 1.0 - smoothstep(0.02, 0.1, fw.y);
    float r = lmH(floor(g));
    float grain = lmN(vec2(uv.x * 1.5, uv.y * 60.0));
    vec3 wood = col * (1.0 + ((r - 0.5) * 0.25 + (grain - 0.5) * 0.15) * k) * (0.9 + 0.2 * lmN(uv * vec2(0.3, 0.8)));
    wood *= 1.0 - 0.35 * (1.0 - smoothstep(0.004, 0.008 + px, min(e.x, e.y))) * k;
    vec2 ss = vec2(1.2, 0.7), g2 = uv / ss;
    g2.x += mod(floor(g2.y), 2.0) * 0.5;
    vec2 f2 = fract(g2), e2 = min(f2, 1.0 - f2) * ss;
    float k2 = 1.0 - smoothstep(0.05, 0.3, px);
    vec3 st = t2.rgb * (1.0 + (lmH(floor(g2)) - 0.5) * 0.14 * k2) * (0.93 + 0.12 * lmMacro);
    st *= 1.0 - 0.4 * (1.0 - smoothstep(0.01, 0.02 + px, min(e2.x, e2.y))) * k2;
    float inlay = lmBand(a, 4.6, 0.05, fw.y);
    col = mix(wood, st, stone);
    col = mix(col, vec3(0.1, 0.09, 0.08), inlay);
    rough = mix(0.6, 0.5, stone); metal = 0.0;
    scanK = 1.0 - stone;
    // soft pools from bollards along both edges
    float pool = exp(-max(6.0 - a, 0.0) / 3.0) * (0.7 + 0.3 * cos(uv.x * 0.785));
    emit = col * vec3(1.0, 0.75, 0.5) * (0.12 + 0.3 * pool);
${TOWER_CODE2}${NEAR_CODE}  }
${SIDE_CODE}  if (kind < 5 || kind >= 20) {
    // Gently damp the sky response after dusk and hold emission steady as exposure adapts.
    float dusk = smoothstep(0.1, 0.7, uLmNight);
    bool glz = kind < 3 || kind == 20 || kind == 21;
    occ *= mix(1.0, kind == 0 ? 0.5 : glz ? 0.65 : 0.75, dusk);
    if (glz) rough = mix(rough, max(rough, 0.25), dusk * (1.0 - probe));
    #ifdef SR_LIT
    if (srBound) emit *= clamp(pow(3.8 / max(srExposure, 1.0), glz ? 0.6 : 0.85), 0.35, 1.4);
    #endif
  }
  // Night gains for the towers; the SkyPark above keeps its own light.
  if (uLmNight > 0.1 && vLmWorld.y < ${nf(ORIGIN[1] + 178)}) {
    float hgt = max(vLmWorld.y - 4.0, 0.0);
    vec2 lp = (fract(vLmWorld.xz / 6.0) - 0.5) * 6.0;
    float pool = exp(-dot(lp, lp) / 5.0);
    if (kind < 3) mbPost = mix(vec3(${nf(NL.win)}), vec3(1.3, 1.0, 0.7), phFar());
    else if (kind == 20) { mbPost = vec3(${nf(NL.atrium)}); mbSpec = mix(1.0, 0.2, uLmNight); mbFill = vec3(0.2); }
    else if (kind == 21) mbPost = mix(vec3(t5.y > 0.5 ? ${nf(NL.lobby)} : 1.2), vec3(1.0), phFar());
    else if (kind == 24) mbPost = mbFill = vec3(1.0, 0.92, 0.78) * ${nf(NL.lobby)} * (0.55 + 1.0 * pool);
    else if (kind == 25) mbPost = vec3(${nf(NL.lobby)});
    else if (kind == 23) {
      // Uplight from the foot and pools under the canopy replace part of the flat fill.
      float up = lmWorldN.y > 0.5 ? 0.6 + 0.8 * pool : lmWorldN.y < -0.5 ? 0.4 + 1.5 * pool : 0.25 + 2.0 * exp(-max(hgt - 0.8, 0.0) / 2.5);
      mbPost = mbFill = ${nf(NL.fill * 0.6)} + vec3(1.1, 0.95, 0.75) * up * ${nf(0.3 + 0.5 * NL.fix)};
    }
    mbPost = mix(vec3(1.0), mbPost, smoothstep(0.1, 0.7, uLmNight)); mbFill = mix(vec3(1.0), mbFill, smoothstep(0.1, 0.7, uLmNight));
  }
${TOWER_PHOTO}${BAY_TOWER_CODE}${RL_TOWER_CODE}${TP_CODE}${RB_CODE}  diffuseColor.rgb = col;
  lmOcc = occ; lmAO = clamp(vLmColor.a * occ, 0.0, 1.0);
  roughnessFactor = clamp(rough, 0.04, 1.0);
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; roughnessFactor = max(rough, 0.3);
  #endif
  metalnessFactor = metal;
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  #ifdef SR_LIT
  srPorosity = (1.0 - clamp(metal, 0.0, 1.0)) * smoothstep(0.2, 0.9, rough);
  #endif
  totalEmissiveRadiance = emit * night + dayEmit * (1.0 - uLmNight);
  if (indoorK > 0.0) {
    #ifdef SR_LIT
    srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0;
    srLocalIrradiance = indoorL / max(srExposure, 0.7) * (1.0 - uLmNight);
    #endif
  }
  #ifdef LM_SCAN_RENDER
  lmScanMask = scanK;
  if (lmBakeOn > 0.0) {
    // Traced occlusion and shadowed light, in the same units as the hand-tuned glow kept on fine detail.
    float sky = clamp(mix(1.0, lmBakeSky, lmS1.z), 0.08, 1.0);
    vec3 baked = kind == 25 ? vec3(0.0) : lmBakeLight * lmS1.x * 0.3;
    baked /= 1.0 + baked * 0.6;
    float comp = 1.0;
    #ifdef SR_LIT
    if (srBound) comp = clamp(pow(3.8 / max(srExposure, 1.0), 0.85), 0.35, 1.4);
    #endif
    float nk = 1.15 * smoothstep(0.05, 0.7, uLmNight) * uLmGlow;
    vec3 hand = emit * night;
    vec3 traced = col * (1.0 - metal * 0.5) * baked * nk * comp * (litK > 0.0 ? litK : 1.0);
    vec3 mixed = hand * (kind == 25 ? 1.0 : lmS1.y) + traced;
    totalEmissiveRadiance = mix(totalEmissiveRadiance, mixed + dayEmit * (1.0 - uLmNight), lmBakeOn);
    if (indoorK > 0.0) {
      diffuseColor.rgb *= mix(1.0, sky, 0.6);
      totalEmissiveRadiance *= mix(1.0, sky, 0.6);
    } else {
      float vis = mix(vLmColor.a, sky * mix(1.0, vLmColor.a, 0.5), lmBakeOn);
      lmOcc *= mix(1.0, sky, 0.7 * lmBakeOn);
      lmAO = clamp(vis * occ, 0.0, 1.0);
      #ifdef SR_LIT
      srSkyVis = vis;
      #endif
    }
    lmBakeOn = 0.0;
  }
  #endif
  `,
  lit: /* glsl */`
  totalEmissiveRadiance *= mbPost;
  reflectedLight.directDiffuse *= mbFill;
  reflectedLight.indirectDiffuse *= mbFill;
  reflectedLight.indirectSpecular *= mbSpec; reflectedLight.directSpecular *= mbSpec;
${PHOTO_LIT}${TP_MINE}${RB_LIT}{${HULL_LIGHT_MINE}
${SIDE_LIT}  if (tpMine) {${TP_LIT}} else {${rblTowerLit(rlTowerLit(BAY_TOWER_LIT))}}
}
  if (meOpen() > 0.0) {
    bool sky = vLmWorld.y > ${(ORIGIN[1] + 171.5).toFixed(1)} || vLmInfo.z < -99.0;
    if (rbMine || tpMine || sky || bayKind == ${SIDE_KIND}) {
      float ex = bayExp();
      totalEmissiveRadiance = meHold(totalEmissiveRadiance * ex, rbMine ? 0 : sky ? 2 : 1) / ex;
    }
  }
  `,
});
