/**
 * Material of the broadleaf trees in the authored stands. By day it shades as the grown street trees do. At night each
 * lit crown shows the uplight baked into it: one beam climbs a limb into its part of the crown, a
 * weaker one picks out another, and the rest stays dim.
 */
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, Vector4, type IUniform, type Texture } from 'three';
import { VEG_GLSL } from '../../core/env';
import { applyHostHooks, extend, kernel } from '../../runtime/bridge';
import { COMMON, FRAG_STATE, WIND } from '../../runtime/glsl';
import { DITHER, ensureEnv, patchLitFragment, rtUniforms } from '../../runtime/material';
import { PULL_GLSL } from '../../runtime/store';
import { lightPerVertex } from './tree-night';

const v4 = (x: number, y: number, z: number, w: number) => ({ value: new Vector4(x, y, z, w) });

export const look = {
  /** Uplight: leaf gain, bark gain, weight of the second beam, contrast of the falloff. */
  gtU: v4(1.05, 2.0, 0.55, 1.45),
  /** Uplight: dim light on the rest of a lit crown, contrast between masses, contrast between sprays, shoulder. */
  gtC: v4(0.05, 0.9, 0.7, 4.0),
  /** Night: sky gain, fill, saturation of unlit leaves, share of engine lamps. */
  gtN: v4(2.1, 0.06, 0.8, 1.0),
  /** Spill from nearby lamps, share of uplight, saturation of lit leaves, warmth of lit leaves. */
  gtS: v4(0.7, 1.0, 1.1, 0.5),
  /** Bark gain, sky on crown tops, light through leaves, day gain. */
  gtD: v4(0.65, 0.6, 0.3, 1.0),
  /** Relief of lit sprays, warmth of lit bark, dim light on unlit trees, paleness of the brightest light. */
  gtK: v4(0.7, 0.8, 0.0, 0.0),
  /** How far light dies toward the crown top, calm of the leaf texture under light, share kept close to the camera, green of lit leaves. */
  gtF: v4(0.4, 0.35, 0.65, 0.3),
};

const IO = 'varying vec2 vVegUv; varying vec2 vVegFade; varying vec4 vGt;\n';
const PARS = VEG_GLSL + COMMON + WIND + PULL_GLSL + IO + /* glsl */ `
attribute vec4 gtI0; // root, width scale
attribute vec4 gtI1; // cos, sin, trunk scale, crown scale
attribute vec4 gtI2; // model knee, seed, tone, hue
attribute vec4 gtI3; // fade, lean xz
attribute vec4 gtI4; // crown centre, radius
attribute vec4 gtI5; // half height, road xz, uplight level
attribute vec4 gtI6; // squeeze toward the road, trim floor, crowd shade, mirror
#ifndef GT_DEPTH
uniform vec4 gtU, gtC, gtS, gtK, gtF;
varying vec4 vGtCol; varying vec3 vGtE; varying vec3 vGtO;
#endif
`;

// Light baked for the two uplights of this model, at the level given to this tree.
const UPLIGHT = /* glsl */ `
vec3 gtUp(vec4 ex, vec3 o, float leaf, float level, float sky) {
  vec2 e = ex.xy * ex.xy * 2.0;
  float b = e.x + e.y * gtU.z;
  if (leaf > 0.5) {
    b = pow(b, gtU.w) * max(1.0 + (ex.z - 0.5) * 2.0 * gtC.y, 0.2);
    // Light dies as it climbs through the crown.
    b *= 1.0 - gtF.x * smoothstep(-0.5, 0.9, o.y);
    float rest = (gtC.x * level + gtK.z) * (1.0 - 0.6 * saturate(o.y * 0.5 + 0.5)) * (0.5 + 0.8 * sky);
    return vec3(1.0, 0.82, 0.56) * (b * level + rest);
  }
  return mix(vec3(1.0, 0.82, 0.56), vec3(1.0, 0.72, 0.42), gtK.y) * (b * level + gtK.z * 0.5);
}
`;

const BODY = /* glsl */ `
{
  int vid = int(vegI2.x) + min(gl_VertexID, int(vegI2.y) - 1);
  uvec4 w0 = vegWord(vid * 2), w1 = vegWord(vid * 2 + 1);
  vec3 p = vec3(vegS16(w0.x), vegS16(w0.x >> 16), vegS16(w0.y));
  vVegUv = unpackHalf2x16(w0.z);
  uint kind = (w0.y >> 24) & 3u;
  float leaf = kind > 1u ? 1.0 : 0.0;
  vVegFade = gtI3.xy;
  vec3 root = gtI0.xyz; float knee = gtI2.x, seed = gtI2.y;
  p.x *= gtI6.w;
  float y = p.y < knee ? p.y * gtI1.z : knee * gtI1.z + (p.y - knee) * gtI1.w;
  float t = saturate(p.y / max(knee, 0.5));
  // Trunks keep their girth while crowns take the layout's width.
  float sx = mix(min(gtI1.w, gtI0.w), gtI0.w, smoothstep(knee * 0.8, knee * 1.6 + 0.5, p.y));
  vec3 rel = vegRotY(vec3(p.x * sx, y, p.z * sx), gtI1.xy);
  rel.xz += gtI3.zw * t * t;
  // The crown draws in on the road side, limbs and leaves together.
  if (gtI6.y > 0.0) {
    float along = max(dot(rel.xz, gtI5.yz), 0.0);
    float k = mix(gtI6.x, 1.0, 0.3 * smoothstep(gtI6.y, gtI6.y + 6.0, rel.y));
    k = mix(1.0, k, smoothstep(0.5, 2.5, along));
    rel.xz -= gtI5.yz * along * (1.0 - k);
  }
  vec3 n = vec3(vegS8(w1.y) * gtI6.w, vegS8(w1.y >> 8), vegS8(w1.y >> 16));
  vec3 wn = normalize(vegRotY(n, gtI1.xy) + vec3(0.0, 1e-5, 0.0));
  #ifdef GT_DEPTH
  vGt = vec4(leaf, 0.0, 0.0, 0.0);
  #else
  vec4 col = vegU8(w0.w), ex = vegU8(w1.x);
  vec3 o = (rel - gtI4.xyz) / max(vec3(gtI4.w, gtI5.x, gtI4.w), vec3(0.4));
  float mass = ex.z, avg = ex.w, sky = saturate((col.a - 0.45) / 0.55);
  float night = smoothstep(0.15, 0.6, vegNight);
  // A crown that fills the view takes less light than one seen down the path.
  float level = gtI5.w * gtS.y * mix(gtF.z, 1.0, smoothstep(14.0, 45.0, distance(root, vegCam))), on = night;
  vGtE = vec3(0.0);
  //GT_GATHER
  if (on > 0.0 && (level > 0.0 || gtK.z > 0.0)) vGtE += gtUp(ex, o, leaf, level, sky) * on;
  float dist = distance(root, vegCam);
  vec4 wnd = vec4(saturate(rel.y / (gtI4.y + gtI5.x)) * mix(0.7, 1.0, leaf), fract(dot(p, vec3(0.13, 0.07, 0.11))), 0.5 * leaf, 0.5 * leaf + 0.3 * (1.0 - leaf) * saturate(length(rel.xz) / 8.0));
  rel += vegWindOffset(root, rel, wn, wnd, vec2(0.2, 0.07), seed, clamp(2.0 - dist / 22.0, 0.0, 1.0) * 0.6);
  vNormal = mat3(viewMatrix) * wn; transformedNormal = vNormal;
  vec3 tone = gtI2.z * vec3(1.0 + gtI2.w, 1.0, 1.0 - gtI2.w);
  vGtCol = vec4(col.rgb * 2.0 * mix(vec3(1.0), tone, leaf), col.a * mix(1.0, gtI6.z, leaf));
  vGtO = o;
  vGt = vec4(leaf, avg, mass, seed);
  #endif
  transformed = root + rel;
  #ifndef GT_DEPTH
  //GARDEN_LIGHT(transformed, wn, root, leaf, avg)
  #endif
}`;

// Spill from the garden light kit's own lamps. The authored uplights stay on where that kit fades out.
const GATHER = /* glsl */ `
vec3 gtGather(vec3 root, vec3 rel, vec3 n, float leaf, float reach, float mass, float sky, inout float on) {
  vec3 acc = vec3(0.0);
  if (glBox.w <= 0.0) return acc;
  float reachOn = max(glOpt.w, smoothstep(0.15, 0.6, srNight)) * (1.0 - smoothstep(glOpt.x, glOpt.y, distance(root, srMainCam)));
  on = reachOn;
  float kit = reachOn * glGrid.w / 1.7;
  if (kit <= 0.0) return acc;
  vec3 p = root + rel;
  ivec2 c = ivec2(floor((p.xz - glBox.xy) * glBox.z));
  if (c.x < 0 || c.y < 0 || c.x >= int(glGrid.x) || c.y >= int(glGrid.y)) return acc;
  int cell = (c.y * int(glGrid.x) + c.x) * 2;
  for (int k = 0; k < 2; k++) {
    vec4 ids = glFetch(cell + k);
    if (ids.x < 0.0) break;
    for (int j = 0; j < 4; j++) {
      if (ids[j] < 0.0) break;
      int b = int(glGrid.z) + int(ids[j]) * 5;
      vec4 A = glFetch(b);
      if (A.w >= 1.5) {
        float rg = A.w - 2.0;
        vec3 v = A.xyz - p; float d2 = dot(v, v), r2 = rg * rg;
        if (d2 > r2) continue;
        vec4 B = glFetch(b + 1), C = glFetch(b + 2);
        vec3 L = v * inversesqrt(max(d2, 1e-4));
        float q = d2 / r2, win = saturate(1.0 - q * q);
        float cone = C.w < -1.5 ? 1.0 : smoothstep(C.w - 0.2, mix(C.w, 1.0, 0.5), dot(-L, C.xyz));
        float fall = min(2.0, (B.w * B.w + 0.5) / (d2 + 0.5)) * win * win;
        float face = leaf > 0.5 ? (0.25 + 0.8 * saturate(dot(n, L) * 0.7 + 0.4)) * mix(0.35, 1.1, max(sky, reach * 0.7)) * (0.6 + 0.8 * mass) : 0.5 * saturate(dot(n, L));
        acc += B.rgb * (0.35 * gtS.x * cone * fall * face);
      }
    }
  }
  return acc * kit;
}
`;

const FPARS = IO + /* glsl */ `
uniform sampler2D gtAlb, gtSrf;
uniform vec4 gtU, gtC, gtN, gtS, gtD, gtK, gtF;
uniform vec3 gtGrade;
varying vec4 vGtCol; varying vec3 vGtE; varying vec3 vGtO;
`;

const SAMPLE = /* glsl */ `
vegLeaf = step(0.5, vGt.x); vegHero = 1.0;
vec2 gdx = dFdx(vVegUv), gdy = dFdy(vVegUv);
vec2 guv = vVegUv;
if (vegLeaf < 0.5) {
  // The bark tile sits in the last cell with wrapped gutters.
  const float gs = 480.0 / 2048.0;
  guv = vec2(1552.0, 16.0) / 2048.0 + fract(vVegUv) * gs;
  gdx = clamp(gdx * gs, -0.004, 0.004); gdy = clamp(gdy * gs, -0.004, 0.004);
}
vec4 vegA = textureGrad(gtAlb, guv, gdx * 0.7, gdy * 0.7);
${DITHER}
if (vegLeaf > 0.5 && vegA.a < 0.5) discard;`;

const SURFACE = /* glsl */ `float gDist = length(vViewPosition);
vegFar = smoothstep(35.0, 140.0, gDist);
vegAbove = vegAboveOf((vec4(normalize(vViewPosition), 0.0) * viewMatrix).y, vegFar);
vegMid = smoothstep(25.0, 90.0, gDist);
vegVar = vGt.z;
vec3 gAlb = vegA.rgb * vGtCol.rgb;
diffuseColor = vec4(gAlb * mix(gtD.x * mix(0.7, 1.0, vegS.b), 1.0, vegLeaf), 1.0);
vegVis = vGtCol.a; vegMicro = mix(0.55, 1.0, vegS.b);
vegLook = vec4(1.7, 1.0, 0.8, 0.6); vegLookWrap = 0.8;
vegGradeK = mix(vec3(1.0), gtGrade, vegLeaf);
vegTransW = mix(0.4, 0.7, vegS.a) * vegLeaf;
vegSelf = vegLeaf * mix(0.35, 1.0, smoothstep(40.0, 90.0, gDist));
`;

const NORMAL = /* glsl */ `
roughnessFactor = vegLeaf > 0.5 ? 0.68 : 0.9;
normal = normalize(vNormal);
{
  vec3 wp = -vViewPosition;
  vec3 q0 = dFdx(wp), q1 = dFdy(wp);
  vec2 tx = dFdx(vVegUv), ty = dFdy(vVegUv);
  vec3 Nc = cross(q0, q1);
  vec3 N = dot(Nc, Nc) > 1e-20 ? normalize(Nc) : normal;
  vec3 p1 = cross(q1, N), p0 = cross(N, q0);
  vec3 T = p1 * tx.x + p0 * ty.x, B = p1 * tx.y + p0 * ty.y;
  float dd = max(dot(T, T), dot(B, B));
  vec2 nx = vegS.rg * 2.0 - 1.0;
  normal = normalize(normal + (T * nx.x + B * nx.y) * (inversesqrt(max(dd, 1e-30)) * mix(1.0, 0.56, vegLeaf)));
}
`;

const POST = /* glsl */ `
{
  const vec3 GW = vec3(0.2126, 0.7152, 0.0722);
  float night = 1.0 - vegDay;
  float engine = 1.0;
  #ifdef GT_KIT
  engine = glEngine;
  #endif
  vec3 ind = reflectedLight.indirectDiffuse, dir = reflectedLight.directDiffuse;
  // Dusk sky reaches crown tops more than undersides.
  float top = mix(1.0, mix(0.55, 1.4, saturate(vGtO.y * 0.6 + 0.5)), gtD.y * vegLeaf);
  vec3 nind = ind * gtN.x * top + material.diffuseContribution * vec3(1.0, 0.95, 0.8) * gtN.y * mix(0.5, 1.3, vegVis) * top;
  nind = mix(nind, vec3(dot(nind, GW)), (1.0 - gtN.z) * vegLeaf);
  vec3 ndir = dir * gtN.w * engine * mix(0.4, 1.3, vegVis);
  ndir /= 1.0 + dot(ndir, GW) * 12.0;
  float dayK = mix(1.0, gtD.w, vegLeaf);
  reflectedLight.indirectDiffuse = mix(ind * dayK, nind, night);
  reflectedLight.directDiffuse = mix(dir * dayK, ndir, night);
  reflectedLight.indirectSpecular *= mix(1.0, 0.2, night);
  reflectedLight.directSpecular *= 1.0 - night;
}`;

const LIT = /* glsl */ `
if (vGtE.r + vGtE.g > 0.0) {
  const vec3 GW = vec3(0.2126, 0.7152, 0.0722);
  float l = max(dot(gAlb, GW), 1e-3);
  vec3 e = vGtE, a;
  if (vegLeaf > 0.5) {
    float hot = max(e.r, max(e.g, e.b)) * gtC.w * 0.1;
    e /= 1.0 + hot;
    // Inside each section some sprays catch the beam and the creases between them stay dark.
    // This goes on after the shoulder, so the brightest masses keep their relief.
    float spray = saturate((vegS.a - 0.55) * 2.0 * gtC.z + 0.5);
    // Leaves turned down toward the lamp catch more of it.
    float down = clamp(1.0 - gtK.x * 1.5 * ((normal - normalize(vNormal)) * mat3(viewMatrix)).y, 0.6, 1.5);
    e *= mix(0.4, 1.5, spray) * down;
    // The brightest leaves pale toward the colour of the lamp.
    float sat = gtS.z * (1.0 - gtK.w * saturate(hot / (1.0 + hot) * 1.5) * spray);
    a = max(mix(vec3(l), gAlb, sat), 0.0) * clamp(pow(0.065 / l, 0.6), 0.65, 1.4);
    // Highlights painted into the leaf texture stay in check under the lamp.
    float la = max(dot(a, GW), 1e-3);
    a *= pow(0.065 / la, gtF.y);
    a = mix(a, dot(a, GW) * vec3(0.82, 1.1, 0.55), gtF.w);
    a *= mix(vec3(1.0), vec3(1.14, 1.1, 0.86), gtS.w);
    // Thin sprays seen against the beam glow warmer.
    a *= mix(vec3(1.0), vec3(1.15, 1.1, 0.75), gtD.z * saturate(vGt.y) * spray);
    e *= 3.2 * gtU.x;
  } else {
    e /= 1.0 + max(e.r, max(e.g, e.b)) * 0.5;
    // Furrows stay dark, so lit bark keeps its grain.
    float grain = clamp(pow(l / 0.07, 1.4), 0.4, 1.8) * mix(0.55, 1.25, saturate((vegS.b - 0.5) * 3.0));
    a = gAlb / l * 0.06 * grain * clamp(dot(vGtCol.rgb, GW) / 0.8, 0.8, 1.3);
    e *= 2.2 * gtU.y;
  }
  outgoingLight += e * a * RECIPROCAL_PI;
}`;

function litMaterial(u: Record<string, IUniform>, perVertex: boolean) {
  const lit = new MeshStandardMaterial({ metalness: 0, roughness: 0.68, side: DoubleSide, alphaTest: 0.5 });
  lit.name = perVertex ? 'dense-stand-trees-night' : 'dense-stand-trees'; lit.shadowSide = DoubleSide;
  applyHostHooks(lit, 0);
  extend(lit, 'dense-stand-trees', u, (s) => {
    s.vertexShader = PARS + s.vertexShader.replace('#include <common>', `#include <common>\n${UPLIGHT}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${BODY}`)
      .replace('#include <shadowmap_vertex>', `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)\nif (vGt.x > 0.5) worldPosition.xyz += vegLightDir * 1.2;\n#endif\n#include <shadowmap_vertex>`);
    kernel?.lookTuning?.foliageLight?.(s, 'vegLeaf');
    patchLitFragment(s, { lite: true, pars: FPARS, surface: `${SAMPLE}\nvec4 vegS = textureGrad(gtSrf, guv, gdx, gdy);\n${SURFACE}`, normal: NORMAL });
    s.fragmentShader = s.fragmentShader.replace('vec3 totalDiffuse', `${POST}\nvec3 totalDiffuse`).replace('#include <opaque_fragment>', `${LIT}\n#include <opaque_fragment>`);
  });
  // Runs after the garden light kit has declared its lights.
  kernel?.extendMaterial?.(lit, {
    id: 'dense-stand-trees-kit', order: 500,
    apply(s) {
      if (!s.vertexShader.includes('vec3 glGather(') || !s.fragmentShader.includes('uniform float glEngine;')) return;
      s.vertexShader = s.vertexShader.replace(/vGlE = glGather\([^\n]*\);/, 'vGlE = vec3(0.0);')
        .replace('void main() {', `${GATHER}\nvoid main() {`)
        .replace('//GT_GATHER', 'vGtE = gtGather(root, rel, wn, leaf, avg, mass, sky, on);');
      // Lamp light goes on after the kit has graded the unlit foliage.
      s.fragmentShader = '#define GT_KIT\n' + s.fragmentShader.replace(LIT, '').replace('#include <opaque_fragment>', () => `${LIT}\n#include <opaque_fragment>`);
    },
  });
  if (perVertex) kernel?.extendMaterial?.(lit, { id: 'dense-stand-trees-night', order: 1000, apply(s) { lightPerVertex(s, { fpars: FPARS, sample: SAMPLE, surface: SURFACE, normal: NORMAL, lit: LIT }); } });
  return lit;
}

/** `night` lights the trees per vertex and is meant for full night only. */
export function materials(store: Texture, albedo: Texture, surface: Texture, grade: number[], lean = false) {
  ensureEnv();
  const u: Record<string, IUniform> = { ...rtUniforms, ...look, vegStore: { value: store }, gtAlb: { value: albedo }, gtSrf: { value: surface }, gtGrade: { value: grade } };
  const lit = litMaterial(u, false), night = lean && kernel?.extendMaterial ? litMaterial(u, true) : null;
  const depth = new MeshDepthMaterial({ alphaTest: 0.5, side: DoubleSide });
  depth.name = 'dense-stand-trees-depth'; depth.shadowSide = DoubleSide; depth.userData.srAdopted = true;
  extend(depth, 'dense-stand-trees-depth', u, (s) => {
    s.vertexShader = '#define GT_DEPTH\n#define VEG_CASTER\n' + PARS + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${BODY}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\nuniform sampler2D gtAlb;\n${IO}${FRAG_STATE}`)
      .replace('#include <map_fragment>', `${DITHER}\nif (vGt.x > 0.5 && texture2D(gtAlb, vVegUv).a < 0.5) discard;`)
      .replace('#include <alphatest_fragment>', '');
  });
  return { lit, night, depth };
}
