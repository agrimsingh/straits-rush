/**
 * Near foliage: on the trees that fill most of the frame, each large card of a grown crown is replaced by a
 * fan of smaller leaf sprays at staggered depths, with self-shadowing traced through the crown and
 * light passing through thin foliage. The sprays come from an atlas of modelled leaves baked by
 * tools/make.sh. Shown in races on the tracks in gate.ts. `?nearleaf=0` turns it off; without the atlas the grown crowns stay as they are.
 */
import { BufferAttribute, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, NearestFilter, RGBAFormat, Vector4 } from 'three';
import type { CompressedTexture, IUniform, Light, MeshStandardMaterial, Object3D, Texture, WebGLRenderer } from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO, isNotFound } from '../../../core/assets-io';
import { vegEnv } from '../core/env';
import { BIG_LAYER } from '../runtime/grade';
import type { AtlasMips } from '../runtime/jobs';
import { arrayTexture, Pool, tryBytes, uploadAndRelease } from '../runtime/library';
import { derivedMaterial } from '../runtime/material';
import type { Img } from '../runtime/mips';
import { depthAlong, FAR, GATHERED, gatherCrown, NEAR, readCrown, STRIDE, template, trimWood, woodRange, type Crown, type Geo, type Template } from './clusters';
import { coverage, crownExtent, frontToBack, pickTrees, type Candidate, type PickView } from './pick';

export const PACK = 'vegetation/nearleaf.pack.bin';
const MAX_TREES = 48;
const INST = 35, TREE = 20;
type V4 = [number, number, number, number];

export interface NearLook {
  /** Share of the traced self-shadow, its strength, sun gain, translucency. */ light: V4;
  /** Cluster scale, spread, depth, shade between the clusters of one fan. */ form: V4;
  /** Turn of edge-on clusters toward the viewer, sun left in deep shade, bend of normals per cluster, shade inside the crown. */ shape: V4;
  /** Saturation, contrast, tone variation between cards, gain. */ grade: V4;
  /** Lift of foliage over the fork, highlight shoulder, relief, unused. */ mass: V4;
  /** Shading across each lobe, flattening of each clump into a shelf, thinning low in the crown, shading across each shelf. */ lobe: V4;
  /** Share of cards given up to openings, rise of the underside, swell of the outline, reach of stray sprays. */ air: V4;
  /** Sharpening, gathering of foliage toward its branch, widening of clusters, roll of clusters. */ fine: V4;
  /** Sun gated by the leaves' own shade, light variation between fans, hue variation, warmth of light through leaves. */ tone: V4;
  /** Sky glowing through thin leaves, sky light gated by the leaves' own shade, unused, falloff from top to underside. */ sky: V4;
  /** Direction of sky light across the crown, narrowing of the crown, stretch of shelves along their branch, cool shade and warm light. */ body: V4;
  /** Share of the traced openness in sky visibility, gathering toward each lobe, stretch of the crown's top, clearance of the shadow lookup in metres. */ canopy: V4;
  /** Sunlight filtering into a crown in open sun: flecks, even fill, falloff with depth, uneven patches of direct sun. */ dapple: V4;
  /** In open sun: easing of the darkening inside the crown, ambient gain, share of both kept from 60 m, change in saturation. */ glow: V4;
  /** Clusters kept round on narrowed trees, normals drawn toward the whole crown's, lift of the deepest shade in open sun, firmer highlight shoulder in open sun. */ join: V4;
  /** Share of given-up cards that fill the shoulders under the top lobe, and widening of that lobe's foot. */ shoulders: number; widen: number;
  /** Share of a stretch's extra sunlight taken back off the leaves, ambient given back for it, lift of the deepest shade, and how far filtered sun gathers into patches and reaches under the top. */ ease: V4;
  /** Whether crowns of small sprays take clusters too. */ gather: number;
  /** Triangle budget, reach in metres and where the coarser clusters take over. */ budget: number; range: number; split: number;
  /** Most trees with clusters, most of those at full detail, and the least share of the frame a crown must cover. */ trees: number; finest: number; least: number;
  /** Gain on the bark's tint and share of the trunk's girth kept. */ bark: number; slim: number;
}
const BASE: NearLook = { light: [0.25, 1.2, 0.95, 1.4], form: [0.95, 1.0, 1.0, 0.45], shape: [0.5, 0.4, 0.5, 0.35], grade: [1.05, 0.95, 1.1, 1.2], mass: [0.4, 14.0, 1.0, 1.0], lobe: [0.2, 0.15, 0.25, 0.25], air: [0.42, 0.1, 0.3, 0.4], fine: [0.1, 0.2, 0.05, 0.3], tone: [0.15, 0.09, 0.45, 0.8], sky: [0.4, 0.1, 0.0, 0.2], body: [0.4, 0.1, 0.1, 0.5], canopy: [0.4, 0.0, 0.0, 0.0], dapple: [1.6, 0.06, 1.2, 0.35], glow: [0.25, 0.15, 0.3, -0.08], join: [0.6, 0.3, 0.002, 0.2], ease: [0.6, 0.8, 0.0012, 1.5], shoulders: 0.2, widen: 1.0, gather: 1, budget: 110e3, range: 80, split: 40, trees: 16, finest: 6, least: 0.003, bark: 0.95, slim: 1.0 };
export const LOOKS: Record<string, NearLook> = { '1': BASE,
  '2': { ...BASE, dapple: [1.0, 0.08, 1.2, 0.35], ease: [0.6, 0.8, 0.0, 0.0] },
  '3': { ...BASE, lobe: [0.3, 0.15, 0.25, 0.3], dapple: [1.4, 0.05, 1.2, 0.35], join: [0.0, 0.2, 0.002, 0.2], ease: [0.6, 0.8, 0.0, 1.5], shoulders: 0, widen: 0 } };
export const nearLook = (q: string | null): NearLook | null => (q === '0' ? null : LOOKS[q ?? '1'] ?? LOOKS['1']);
/** Whether clusters drawn from this atlas layer can be shown. */
const canDraw = (c: Crown | null): c is Crown => !!c && c.layer >= BIG_LAYER;

const KEYS = ['light', 'form', 'shape', 'grade', 'mass', 'lobe', 'air', 'fine', 'tone', 'sky', 'body', 'canopy', 'dapple', 'glow', 'join', 'ease'] as const;
const uname = (k: string) => 'nl' + k[0].toUpperCase() + k.slice(1);
const IO = 'varying vec4 vNl;\nvarying vec4 vNl2;\nvarying vec3 vNl3;\n';
const UNIFORMS = KEYS.map((k) => `uniform vec4 ${uname(k)};\n`).join('');
const PARS = /* glsl */ `
attribute vec4 nlInfo; // turn, tilt, size, random
attribute vec3 nlPivot;
attribute vec4 nlI0; // centre, card size
attribute vec4 nlI1; // normal, seed
attribute vec4 nlI2; // tint, sky visibility
attribute vec4 nlI3; // share of the crown nearer the sun, uneven field, tree, atlas row
attribute vec4 nlI4; // heading, tilt, openness, height in the crown + reach
attribute vec4 nlI5; // offset from the lobe centre, lobe rank
attribute vec4 nlI6; // offset from the clump centre, clump rank
attribute vec4 nlI7; // opening order, outline push, clump radius, closeness to a window
attribute vec3 nlI8; // growth direction
uniform highp sampler2D nlTrees;
float nlDepth = 0.0, nlShift = 0.0, nlOpen = 0.0, nlRand = 0.5, nlCrown = 1.0, nlHigh = 0.5, nlMassK = 0.0, nlRim = 0.0, nlHue = 0.0, nlWin = 0.0, nlVary = 0.0, nlPast = 0.0, nlField = 0.0, nlClump = 0.5;
vec3 nlOut = vec3(0.0, 1.0, 0.0);
float nlHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec3 nlDir(float h, float t) { return vec3(sin(h) * cos(t), sin(t), cos(h) * cos(t)); }
`;

const INPUT = /* glsl */ `
  int nt = int(nlI3.z + 0.5);
  vegI0 = texelFetch(nlTrees, ivec2(0, nt), 0); vegI1 = texelFetch(nlTrees, ivec2(1, nt), 0);
  vec4 iMdl = texelFetch(nlTrees, ivec2(2, nt), 0), nlM = texelFetch(nlTrees, ivec2(3, nt), 0), nlB = texelFetch(nlTrees, ivec2(4, nt), 0);
  float sd = nlI1.w, h1 = nlHash(sd * 13.1 + nlInfo.w * 7.7), h2 = nlHash(sd * 5.3 + nlInfo.w * 3.1 + 1.7), h3 = fract(h1 * 7.13 + h2 * 3.7), h4 = fract(sd * 17.31 + 0.37);
  float cs0 = nlI0.w;
  vec3 outN = normalize(nlI1.xyz);
  float high = floor(nlI4.w) / 255.0, reach = fract(nlI4.w) * 1.6;
  float low = 1.0 - smoothstep(0.0, 0.45, high);
  float cm = min(cs0, 2.5);
  float row = nlI3.w;
  // Habits of the dense, drooping, open and fine families: how flat their shelves lie, how far tips droop, how open they are.
  vec3 habit = row < 0.5 ? vec3(0.6, 0.0, 0.8) : row < 1.5 ? vec3(1.0, 0.3, 1.0) : row < 2.5 ? vec3(0.8, 0.1, 1.25) : vec3(1.2, 0.2, 1.1);
  vec3 G = normalize(nlI8.xyz + vec3(1e-4, 0.0, 0.0));
  // Each branch's foliage settles into a shelf along it.
  vec3 rel6 = nlI6.xyz * nlI7.z;
  // Foliage gathers toward the heart of its branch's mass, which opens gaps between masses.
  vec3 home = nlI0.xyz + G * (dot(rel6, G) * nlBody.z) - (rel6 - G * dot(rel6, G)) * nlFine.y;
  home.y -= rel6.y * nlLobe.y * habit.x;
  // The crown swells out and draws in, which keeps the outline uneven.
  vec3 away = home - nlB.xyz;
  home += normalize(away * vec3(1.0, 0.7, 1.0) + vec3(0.0, 1e-3, 0.0)) * (nlI7.y * nlAir.z * cm * smoothstep(0.2, 0.9, reach + high * 0.4));
  // Crowns draw in at the sides, most low down, so neighbours part.
  // Trees already narrowed to fit their site keep their width.
  float squeezed = clamp((1.0 - vegI1.z) * 2.5, 0.0, 1.0) * nlJoin.x;
  home.xz = nlB.xz + (home.xz - nlB.xz) * (1.0 - nlBody.y * mix(1.4, 0.7, high) * (1.0 - squeezed));
  home -= nlI5.xyz * vec3(1.0, 0.3, 1.0) * (nlCanopy.y * cm);
  home.y += (home.y - nlB.y) * nlCanopy.z * step(nlB.y, home.y);
  // The underside rises, most over the fork, which leaves the limbs in view.
  float rise = nlAir.y * nlB.w * mix(1.5, 0.4, smoothstep(0.2, 1.0, reach)) * clamp(1.0 + nlI7.y * 0.8 + (nlI6.w - 0.5) * 0.5, 0.3, 1.7);
  home.y += rise * (1.0 - high) * (1.0 - high) + nlMass.x * cm * low * (1.0 - smoothstep(0.3, 0.9, reach));
  // Cards at the edge of an opening shrink before they vanish.
  float held = mix(0.7, 1.0, smoothstep(nlAir.x, nlAir.x + 0.1, nlI7.x));
  float h0 = nlI4.x, t0 = nlI4.y;
  vec3 f0 = nlDir(h0, t0), s0 = vec3(cos(h0), 0.0, -sin(h0)), u0 = cross(f0, s0);
  // The fan follows its shoot, each at its own angle.
  vec3 grow = normalize(G + outN * 0.5 + nlI6.xyz * 0.35 + vec3(h4 - 0.5, fract(h4 * 7.7) - 0.5, fract(h4 * 3.3) - 0.5) * 0.8 + vec3(1e-3, 0.0, 0.0));
  vec3 across = normalize(cross(grow, vec3(0.0, 1.0, 0.0)) + vec3(1e-3, 0.0, 0.0)), over = cross(across, grow);
  vec3 pr = vec3(nlPivot.x, nlPivot.y * (h4 < 0.5 ? 1.0 : -1.0), nlPivot.z) + (vec3(h1, h2, h3) - 0.5) * 0.16;
  vec3 fan = (grow * pr.x + across * pr.y) * nlForm.y + over * pr.z * nlForm.z;
  fan.y -= max(pr.x, 0.0) * habit.y;
  // Part of the spread stays in the card's own plane, which keeps the crown covered.
  vec3 flat2 = (s0 * pr.x + u0 * pr.y * 0.8) * nlForm.y + f0 * pr.z * nlForm.z;
  vec3 pv = mix(fan, flat2, 0.35);
  // The tip of each outer fan reaches past the others and frays the outline.
  nlRim = step(0.25, pr.x + 0.1 * h2) * smoothstep(0.35, 0.8, nlI4.z);
  pv += grow * (nlRim * nlAir.w * (0.1 + 0.2 * h2));
  vec3 ctr = home + pv * cs0;
  // Clusters keep their own heading; those seen edge-on turn part of the way to the viewer.
  vec3 camM = vegUnrotY(vegCam - vegI0.xyz, vegI1.xy) / (vegI0.w * vec3(vegI1.z, 1.0, vegI1.z));
  vec3 toV = camM - ctr;
  float hd = h0 + nlInfo.x + (h3 - 0.5) * 0.5;
  float dv = atan(toV.x, toV.z + 1e-4) - hd;
  dv = mod(dv + 1.5708, 3.14159) - 1.5708;
  hd += dv * nlShape.x * smoothstep(0.5, 1.5, abs(dv));
  float tl = clamp(t0 + nlInfo.y, -0.3, 0.95);
  vec3 face = nlDir(hd, tl), side = vec3(cos(hd), 0.0, -sin(hd)), up = cross(face, side);
  vec2 cn = position.xy;
  float gone = h1 < nlLobe.z * low ? 0.0 : 1.0;
  float sz = nlInfo.z * (0.78 + 0.44 * h2) * nlForm.x * gone * held * (1.0 - 0.15 * nlRim * min(nlAir.w, 1.0));
  // Clusters are wider than tall and lean the way their shoot grows.
  float stc = nlFine.z * habit.x * (0.5 + h3);
  float lean = clamp(dot(grow, side), -1.0, 1.0) * (0.4 - grow.y);
  float rl0 = ((h2 - 0.5) * 1.4 - lean) * nlFine.w;
  vec2 cs2 = cn * vec2(1.0 + stc, 1.0 - stc * 0.6);
  cs2 = vec2(cs2.x * cos(rl0) - cs2.y * sin(rl0), cs2.x * sin(rl0) + cs2.y * cos(rl0));
  vec3 off = (side * cs2.x + up * cs2.y + face * (position.z * 0.2 - 0.06)) * sz;
  // Leaves keep their proportions when the tree is narrowed.
  float un = mix(1.0, vegI1.z, nlJoin.x);
  off.xz /= un; off *= mix(1.0, un, 0.4);
  vec3 q = pv + off;
  transformed = home + q * cs0;
  // Normals stay close to the crown's own, so light falls across it in broad shapes.
  vec3 whole = normalize(normalize(away * vec3(1.0, 1.3, 1.0) + vec3(0.0, 1e-3, 0.0)) + vec3(0.0, 0.25, 0.0));
  vec3 iN = normalize(mix(outN, whole, nlJoin.y) + (side * cs2.x + up * cs2.y) * 0.5 + pv * nlShape.z + vec3(0.0, 0.1, 0.0));
  nlMassK = clamp(nlI5.y + q.y * 0.3, -1.5, 1.5) * nlLobe.x + clamp(nlI6.y + q.y * (cs0 / max(nlI7.z, 0.3)) * 0.6, -1.5, 1.5) * nlLobe.w;
  nlOut = normalize(vegRotY(outN, vegI1.xy));
  // The cell whose natural rim points the way this cluster grows.
  vec3 od = normalize(outN + grow * 0.6 + pv);
  vec2 o2 = vec2(dot(od, side), dot(od, up) + 0.15);
  float ang = degrees(atan(o2.y, abs(o2.x))) + (h1 - 0.5) * 40.0;
  float col = clamp(floor((ang + 25.0) / 30.0), 0.0, 3.0);
  float flip = o2.x < 0.0 ? -1.0 : 1.0;
  vec2 cuv = clamp(vec2(cn.x * flip, cn.y) + 0.5, 0.004, 0.996);
  vVegUv = (vec2(col, 3.0 - row) + cuv) * 0.25;
  nlCrown = nlI4.z; nlHigh = high; nlWin = nlI7.w; nlClump = fract(nlI6.w * 9.17 + 0.3);
  // Within one fan the outer and upper clusters are more exposed.
  nlOpen = clamp(dot(pv, outN) * 3.0 + pv.y * 2.0 + cs2.y * 0.6 + (fract(h3 * 5.3) - 0.5) * 0.8, -1.0, 1.0);
  nlRand = h2;
  // Foliage drawn inward reads the shadow map from where its card stood.
  nlShift = max(-dot(vegRotY(home - nlI0.xyz, vegI1.xy), vegLightDir), 0.0) * vegI0.w;
  // Metres along the sunlight to clear the crown.
  nlPast = clamp((nlM.w + 3.0 - transformed.y) / max(vegLightDir.y, 0.4), 3.0, 22.0) * vegI0.w;
  nlField = nlI3.y;
  nlDepth = max(nlI3.x - dot(vegRotY(q, vegI1.xy), vegLightDir) * 0.3, 0.0);
  // Under the top of the crown the caster's hard edge gives way in patches, so the upper masses join the lower.
  nlShift += nlEase.w * smoothstep(0.3, 0.6, high) * smoothstep(0.3, 0.8, nlCrown) * (0.4 + 1.2 * nlClump) * vegI0.w;
  vec3 tint = max(nlM.z + (nlI2.rgb - nlM.z) * nlGrade.z, 0.2);
  float ts = fract(vegI1.w);
  nlHue = ((fract(ts * 31.7 + 0.21) - 0.5) * 1.2 + (fract(nlI5.w * 5.13) - 0.5) * 0.7 + (fract(nlI6.w * 7.31) - 0.5) * 0.6) * nlTone.z;
  nlVary = ((fract(h4 * 5.91) - 0.5) * 2.0 + (fract(nlI6.w * 3.77) - 0.5) * 1.5 + (fract(ts * 17.3 + 0.6) - 0.5) * 1.2) * nlTone.y;
  vec4 iTint = vec4(tint * 0.5, clamp(mix(nlI2.a, 0.5 + 0.5 * nlCrown, nlCanopy.x) + nlOpen * 0.1, 0.0, 1.0));
  vec4 iWind = vec4(clamp(transformed.y / max(nlM.w, 1.0), 0.0, 1.0), fract(sd + h1 * 0.1), 0.3 + 0.6 * abs(cn.y), 0.55);
  vec4 iPart = vec4(nlM.x, 0.68, 2.0, nlM.y);
`;

const VERTEX = /* glsl */ `
  {
    float day = 1.0 - smoothstep(0.1, 0.7, vegNight);
    vec3 V = normalize(cameraPosition - transformed);
    float vl = saturate(dot(-V, vegLightDir));
    float sun = mix(nlShape.y, 1.05, exp(-nlDepth * 2.6 * nlLight.y));
    float thruK = exp(-nlDepth * 1.0 * nlLight.y);
    float ndl = dot(wn, vegLightDir);
    // Sunlight crosses leaves most strongly when looking into the sun, and shows most at the rim.
    float fwd = 0.3 + 0.6 * vl + 1.0 * vl * vl * vl;
    float back = saturate(0.7 - ndl * 0.7);
    float edge = 1.0 - abs(dot(nlOut, V));
    float thinK = max(smoothstep(0.35, 0.95, nlCrown + nlOpen * 0.15), nlWin * 0.7);
    float thru = (fwd * back + 0.4 * edge * edge * edge) * thruK * nlLight.w * (0.6 + 0.8 * nlRand) * mix(0.3, 1.25, thinK) * (1.0 + nlRim * 0.4);
    // Exposure: in the crown, down its height, across its masses, within the fan and toward the brightest sky.
    float skyD = dot(wn, normalize(vec3(vegLightDir.x, 1.2, vegLightDir.z))) - 0.35;
    float ex = (nlCrown - 0.6) * 2.0 * nlShape.w + (smoothstep(0.05, 0.85, nlHigh) - 0.55) * 2.0 * nlSky.w + nlMassK + nlOpen * nlForm.w + skyD * nlBody.x + nlVary;
    ex = ex > 0.0 ? ex * 0.7 : ex;
    float amb = exp2(clamp(ex, -1.3, 0.6)) * (1.0 + max(nlSun.w - 1.0, 0.0) * nlEase.y);
    float patchy = exp2(clamp(nlField * nlDapple.w, -1.8, 1.2));
    // Where a stretch hardens the sun and thins the fill, foliage gives part of that back.
    float hard = max(nlSun.w - 1.0, 0.0);
    vNl = vec4(patchy / (1.0 + hard * nlEase.x) * mix(1.0, sun, nlLight.x) * nlLight.z * (1.0 + nlVary + nlOpen * nlForm.w * 0.6 + (nlRand - 0.5) * nlForm.w * 0.8), amb, thru * day, day);
    float glow = nlSky.x * (0.35 + 0.65 * edge * edge) * thinK * (0.5 + nlRand) * (1.0 + nlRim * 0.5);
    vNl2 = vec4(0.0, 0.0, nlHue, glow);
    // Scattered sprays inside the crown catch sunlight that slipped through the foliage above.
    float caught = mix(0.2, 1.0, exp(-nlDepth * nlDapple.z)) * (0.4 + 1.2 * nlRand) * max(1.0 + nlField * 0.8 + nlOpen * 0.4, 0.1);
    // Whole sprays may catch it together, most on the side of the crown that faces the sun.
    float facing = smoothstep(-0.6, 0.7, dot(nlOut, vegLightDir));
    float group = smoothstep(0.25, 0.85, nlClump * 0.6 + (nlField * 0.5 + 0.5) * 0.4 + nlOpen * 0.15);
    caught = mix(caught, mix(0.25, 1.0, exp(-nlDepth * nlDapple.z)) * (0.15 + 1.7 * group) * (0.5 + 1.0 * facing) * (0.8 + 0.4 * nlRand), saturate(nlEase.w));
    vNl3 = vec3(nlPast, caught * day, mix(1.0, nlGlow.z, smoothstep(25.0, 60.0, dist)));
  }
`;
const DETAIL = /* glsl */ `
    float lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Sharpen against a coarser mip, so leaf groups stay crisp at a distance.
    float lb = dot(vegTap(true, false, tc, dx * 5.0, dy * 5.0).rgb, vec3(0.2126, 0.7152, 0.0722));
    c *= clamp(1.0 + (lc - lb) / (lb + 0.02) * nlFine.x, 0.75, 1.3);
    c *= clamp(1.0 + dot(bump, viewMatrix[1].xyz) * 0.5 * nlMass.z, 0.7, 1.3);
    float rl = clamp(1.0 + dot(bump, mat3(viewMatrix) * vegLightDir) * 1.0 * nlMass.z, 0.5, 1.6);
    // The leaves' own light and shade gates the sun, so crevices inside a lit clump stay dark.
    float gate = mix(1.0, clamp(pow(max(mix(lc, lb, 0.5), 0.004) / 0.075, 0.8), 0.4, 1.5), nlTone.x);
    dSun = vNl.x * rl * gate;
    dSelf = 1.0;
    dPast = vNl3.x;
    dFill = mix(1.0, pow(vNl.y, -nlGlow.x) * (1.0 + nlGlow.y), vNl3.z);
    float fleck = mix(smoothstep(0.7, 1.8, mix(lc, lb, 0.4) / 0.08), 0.45 * smoothstep(0.5, 1.5, mix(lc, lb, 0.6) / 0.08), saturate(nlEase.w));
    dFilt = vec3(1.05, 1.1, 0.75) * (vNl3.y * vNl3.z * (nlDapple.x * fleck + nlDapple.y));
    dAmb = vNl.y * mix(1.0, gate, nlSky.y) + vNl2.w * sf.a * sf.a;
    // Light that has crossed a leaf comes out warmer and greener.
    dThru = mix(vec3(1.35), vec3(1.4, 1.45, 0.7), nlTone.w) * (min(vNl.z, 2.5) * sf.a * sf.a * 1.5);`;
const GRADE = /* glsl */ `
vec3 dGrade(vec3 sum) {
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float l = max(dot(sum, W), 1e-5);
  float l2 = 0.035 * pow(l / 0.035, nlGrade.y) * nlGrade.w;
  l2 += (0.0015 + nlEase.z) * (1.0 - smoothstep(0.0, 0.02 + nlEase.z * 6.0, l2));
  // In open sun the deepest shade keeps some light bounced off the street.
  l2 += nlJoin.z * dOpen * vNl3.z * (1.0 - smoothstep(0.0, 0.03, l2));
  // A soft shoulder keeps sunlit leaves from turning pale.
  float over = max(l2 - 0.055, 0.0); l2 = min(l2, 0.055) + over / (1.0 + over * nlMass.y * (1.0 + nlJoin.w * dOpen));
  vec3 o = max(mix(vec3(l), sum, nlGrade.x + nlGlow.w * dOpen), 0.0);
  // Trees and limbs lean toward yellow or blue-green; shade runs cooler and lit leaves warmer.
  float warm = vNl2.z + min(vNl2.w, 1.0) * 0.2 * nlTone.w + (smoothstep(0.015, 0.09, l) - 0.4) * 0.5 * nlBody.w;
  o *= vec3(1.0 + 0.35 * warm, 1.0, max(1.0 - 0.45 * warm, 0.3));
  o *= l2 / max(dot(o, W), 1e-5);
  return mix(sum, o, vNl.w);
}
`;

class ClusterBatch {
  geo = new InstancedBufferGeometry();
  mesh: Mesh;
  data!: Float32Array; buf!: InstancedInterleavedBuffer; n = 0;
  readonly tris: number;
  constructor(t: Template, mat: MeshStandardMaterial, order: number) {
    this.tris = t.index.length / 3;
    this.geo.setAttribute('position', new BufferAttribute(t.position, 3));
    this.geo.setAttribute('normal', new BufferAttribute(t.normal, 3));
    this.geo.setAttribute('nlInfo', new BufferAttribute(t.info, 4));
    this.geo.setAttribute('nlPivot', new BufferAttribute(t.pivot, 3));
    this.geo.setIndex(new BufferAttribute(t.index, 1));
    this.grow(1024);
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
    this.mesh.receiveShadow = true; this.mesh.renderOrder = order;
    this.mesh.name = 'vegetation-nearleaf'; this.mesh.userData.perfLayer = 'vegetation'; this.mesh.userData.noReflection = true;
  }
  grow(cap: number) {
    const d = new Float32Array(cap * INST);
    if (this.data) { d.set(this.data); this.geo.dispose(); (this.geo as any)._maxInstanceCount = undefined; }
    this.data = d;
    this.buf = new InstancedInterleavedBuffer(d, INST, 1).setUsage(DynamicDrawUsage);
    for (let k = 0; k * 4 < INST; k++) this.geo.setAttribute(`nlI${k}`, new InterleavedBufferAttribute(this.buf, Math.min(4, INST - k * 4), k * 4));
  }
  reserve(n: number) { if ((this.n + n) * INST > this.data.length) this.grow(Math.max(this.data.length / INST * 2, this.n + n)); }
  commit() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * INST); this.buf.needsUpdate = true; }
  }
}

interface Lit { crown: Crown; key: string; sun: Float32Array }

/** The atlas compressed offline, or null when the pack holds plain images. */
async function compressed(r: WebGLRenderer, aniso: number) {
  if (!assetIO.peek('vegetation/nearleaf/albedo.ktx2')) return null;
  const loader = new KTX2Loader().setWorkerLimit(2).detectSupport(r);
  try {
    const maps = await Promise.all(['albedo', 'surface'].map(async (m) => {
      const buf = await assetIO.read(`vegetation/nearleaf/${m}.ktx2`);
      return new Promise<CompressedTexture>((ok, no) => loader.parse(buf, ok, no));
    }));
    let bytes = 0;
    const tex = maps.map((t, i) => {
      const chain: Img[] = (t.mipmaps as unknown as { data: Uint8Array; width: number; height: number }[]).map((m) => ({ w: m.width, h: m.height, data: m.data }));
      for (const m of chain) bytes += m.data.byteLength;
      const a = arrayTexture([chain], i === 0, i === 0 ? aniso : 1, t.format);
      uploadAndRelease(r, a);
      return a;
    });
    return { tex: tex as Texture[], mb: bytes / 1048576 };
  } finally { loader.dispose(); }
}

export class NearLeaf {
  readonly look = {} as Record<(typeof KEYS)[number], Vector4>;
  readonly material: MeshStandardMaterial;
  readonly stats = { trees: 0, far: 0, tris: 0, draws: 0 };
  enabled = true;
  /** Whether the race being run is on a track that shows near foliage. */
  shown = true;
  private pools: ClusterBatch[];
  private trees = new Float32Array(MAX_TREES * TREE);
  private treeTex: DataTexture;
  private lit = new Map<number, Lit>();
  private tiers = new Map<number, boolean>();
  private count = 0;
  private view: PickView = { view: [], fx: 1, fy: 1, margin: 0 };
  private eye = [0, 0, 0];
  private cands: Candidate[] = [];
  private pool: Candidate[] = [];
  private picked = new Map<number, boolean>();
  private order = new Int32Array(1024);
  /** Direction of the light that casts, and its strength over the environment's. */
  private sun = new Vector4(...vegEnv.lightDir, 1);
  private traced = [0, 0, 0];
  private caster: Light | null = null;
  private lookFor = 0;

  constructor(readonly cfg: NearLook, private tex: Texture[], atlases: Record<string, IUniform>, volume: Record<string, IUniform> | undefined, root: Object3D, rich: boolean) {
    this.cfg = { ...cfg };
    const own: Record<string, IUniform> = {};
    for (const k of KEYS) own[uname(k)] = { value: (this.look[k] = new Vector4(...cfg[k])) };
    this.treeTex = new DataTexture(this.trees, TREE / 4, MAX_TREES, RGBAFormat, FloatType);
    this.treeTex.minFilter = this.treeTex.magFilter = NearestFilter; this.treeTex.needsUpdate = true;
    this.material = derivedMaterial({
      id: 'veg-inst-nearleaf' + (rich ? '-rich' : ''),
      uniforms: { ...atlases, vegBigAlb: { value: tex[0] }, vegBigSrf: { value: tex[1] }, ...volume, nlTrees: { value: this.treeTex }, nlSun: { value: this.sun }, ...own },
      light: 'nlSun',
      // Fine leaves stay crisp at a distance.
      sharp: 0.5,
      daylight: true,
      pars: IO + UNIFORMS + PARS, input: INPUT, vertex: VERTEX, fpars: IO + UNIFORMS, detail: DETAIL, grade: GRADE,
      // The crown's own caster shades it as on any grown tree; traced shade adds to it.
      bias: `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)
{ float facing = dot(mat3(viewMatrix) * vegLightDir, normalize(vNormal));
  float reach = 2.5 * saturate(0.2 - facing) * smoothstep(0.75, 1.0, vVegTint.a);
  worldPosition.xyz += vegLightDir * (biasV * (1.0 + reach) + nlShift + nlCanopy.w); }
#endif`,
    }, rich);
    this.pools = [NEAR, FAR].map((h, i) => { const p = new ClusterBatch(template(h), this.material, i ? -4.7 : -5); root.add(p.mesh); return p; });
  }
  /** Loads the atlas. Null when it is missing. */
  static async load(r: WebGLRenderer, aniso: number): Promise<{ tex: Texture[]; mb: number } | null> {
    try {
      const files = (await assetIO.index().catch(() => null))?.files;
      if (files && !(PACK in files)) return null;
      await assetIO.mount(PACK, 'vegetation/nearleaf/', { mode: 'whole' });
      const packed = await compressed(r, aniso);
      if (packed) return packed;
      const [albedo, surface] = await Promise.all([tryBytes('nearleaf/albedo.webp'), tryBytes('nearleaf/surface.webp')]);
      if (!albedo || !surface) return null;
      const pool = new Pool();
      try {
        const m = await pool.run<AtlasMips>({ type: 'mips', id: 'nearleaf', leaf: true, size: 2048, surfSize: 1024, albedo, surface }, [albedo, surface]);
        const a = arrayTexture([m.albedo], true, aniso), s = arrayTexture([m.surface], false, 1);
        uploadAndRelease(r, a); uploadAndRelease(r, s);
        return { tex: [a, s], mb: ((2048 * 2048 + 1024 * 1024) * 4 * 1.33) / 1048576 };
      } finally { pool.dispose(); }
    } catch (e) { if (!isNotFound(e)) console.debug('[vegetation] near foliage unavailable', e); return null; }
  }
  static woodRange = woodRange;
  /** Wood to draw under a crown's clusters. */
  wood(c: Crown, position: Float32Array, index: Uint16Array | Uint32Array, n: number) { return trimWood(c, position, index, n, this.cfg.slim, this.cfg.air[0]); }
  /** The grown species whose look a crown of small sprays borrows, if it takes clusters. */
  static gathers(species: string) { return GATHERED[species]?.like; }
  static gather(g: Geo, seed: number, species: string, layer: number) {
    const cards = GATHERED[species] && gatherCrown(g, GATHERED[species].family, layer, seed), c = cards ? readCrown(cards, seed) : null;
    if (c) c.gathered = true;
    return canDraw(c) ? c : null;
  }
  /**
   * Follow the sun that actually lights the scene, which a stretch may turn or strengthen. Call before
   * drawing. True when it has turned far enough for the traced shade to be redone.
   */
  follow(scene: Object3D) {
    if (!this.caster?.parent && this.lookFor-- <= 0) { this.lookFor = 120; this.caster = (scene.getObjectByName('sr-sun') as Light | undefined) ?? null; }
    const L = this.caster?.parent ? this.caster : null, [x, y, z] = vegEnv.lightDir;
    const len = L ? L.position.length() : 0;
    if (L && len > 1e-4) this.sun.set(L.position.x / len, L.position.y / len, L.position.z / len, vegEnv.lightIntensity > 0.1 ? Math.min(2, L.intensity / vegEnv.lightIntensity) : 1);
    else this.sun.set(x, y, z, 1);
    const t = this.traced;
    return this.count > 0 && t[0] * this.sun.x + t[1] * this.sun.y + t[2] * this.sun.z < 0.998;
  }
  static crown(g: Geo, seed: number) { const c = readCrown(g, seed); return canDraw(c) ? c : null; }
  /** Clusters are a daylight treatment; dusk and night keep the stock crowns. */
  get active() { return this.enabled && this.shown && vegEnv.night < 0.2; }

  cost(c: Crown, far: boolean) { const cut = this.look.air.x; return Math.round((far ? c.far * this.pools[1].tris : c.n * this.pools[0].tris) * (1 - cut * (1 - this.cfg.shoulders))); }
  /** Whether a tree at this distance takes the coarser clusters. */
  tier(id: number, dist: number) { return dist > this.cfg.split * (this.tiers.get(id) === false ? 1.12 : 1); }
  isFar(id: number) { return this.tiers.get(id) ?? true; }

  /** Start choosing trees for a camera, or for all around `eye` when `view` is null. */
  survey(view: ArrayLike<number> | null, proj: ArrayLike<number>, eye: { x: number; y: number; z: number }, margin: number) {
    const v = this.view, e = this.eye; v.view = view; v.fx = proj[0]; v.fy = proj[5]; v.margin = margin;
    // After a jump the last choice means nothing.
    if (Math.hypot(eye.x - e[0], eye.y - e[1], eye.z - e[2]) > 20) { this.picked.clear(); this.tiers.clear(); }
    e[0] = eye.x; e[1] = eye.y; e[2] = eye.z;
    this.cands.length = 0;
  }
  /** Offer a tree standing at (x, y, z). `wood` and `farWood` are the triangles of its trunk at each detail. */
  offer(c: Crown, id: number, x: number, y: number, z: number, sc: number, spread: number, dist: number, k: number, wood: number, farWood: number) {
    const was = this.picked.get(id), held = was !== undefined;
    if (dist > this.cfg.range * k * (held ? 1.08 : 1)) return;
    const [r, h] = (c.extent ??= crownExtent(c));
    const cy = y + (c.base + c.top) * 0.5 * sc, rw = r * sc * spread, hw = h * sc, e = this.eye;
    const cover = this.view.view ? coverage(this.view, x, cy, z, rw, hw) : Math.min(1, (rw * hw) / Math.max(1, (x - e[0]) ** 2 + (cy - e[1]) ** 2 + (z - e[2]) ** 2));
    if (cover <= 0) return;
    const o = (this.pool[this.cands.length] ??= { id, cover, far: false, fine: 0, coarse: 0, held, heldFine: false });
    o.id = id; o.cover = cover; o.held = held; o.heldFine = was === false;
    o.far = this.tier(id, dist / k);
    o.fine = o.far ? 0 : this.cost(c, false) + wood; o.coarse = this.cost(c, true) + farWood;
    this.cands.push(o);
  }
  /** Choose among the trees offered. `k` scales the allowance with quality. */
  pick(k: number) {
    const { trees, finest, budget, least } = this.cfg;
    pickTrees(this.cands, { trees: Math.min(MAX_TREES - 8, Math.round(trees * k)), fine: Math.round(finest * k), budget: budget * k, least: least / (k * k) }, this.picked);
    if (this.tiers.size > 256) this.tiers.clear();
    for (const [id, far] of this.picked) this.tiers.set(id, far);
  }
  has(id: number) { return this.picked.has(id); }

  begin() {
    if (!this.active) this.picked.clear();
    if (!this.caster) this.sun.set(...vegEnv.lightDir, 1);
    this.traced = [this.sun.x, this.sun.y, this.sun.z]; for (const p of this.pools) p.n = 0; this.count = 0; this.stats.trees = this.stats.far = this.stats.tris = 0; }

  /** Add one tree. `a` holds its instance record (vegI0..vegI2) at `o`. */
  add(c: Crown, id: number, a: Float32Array, o: number, far: boolean) {
    if (this.count >= MAX_TREES) return false;
    const t = this.count++, D = c.data, T = this.trees, b = t * TREE;
    for (let k = 0; k < 12; k++) T[b + k] = a[o + k];
    T[b + 12] = c.layer; T[b + 13] = c.code; T[b + 14] = c.tone; T[b + 15] = c.top;
    T[b + 16] = c.mid[0]; T[b + 17] = c.mid[1]; T[b + 18] = c.mid[2]; T[b + 19] = c.top - c.base;
    const sc = a[o + 3], co = a[o + 4], si = a[o + 5], sp = a[o + 6];
    const lx = this.sun.x, ly = this.sun.y, lz = this.sun.z;
    // Sun direction in model space.
    let mx = (lx * co - lz * si) / sp, my = ly, mz = (lx * si + lz * co) / sp;
    const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
    const key = `${Math.round(mx * 40)},${Math.round(my * 40)},${Math.round(mz * 40)}`;
    const cut = this.look.air.x, { shoulders, widen } = this.cfg;
    const moved = (d: number) => D[d + 25] < cut && D[d + 36] > 0 && D[d + 36] < shoulders;
    let L = this.lit.get(id);
    const lk = `${key}/${cut}/${shoulders}`;
    if (!L || L.crown !== c || L.key !== lk) {
      if (this.lit.size > 128) this.lit.clear();
      const sun = L && L.crown === c ? L.sun : new Float32Array(c.n);
      const trace = (d: number, at: number) => depthAlong(c, D[d + at], D[d + at + 1], D[d + at + 2], mx, my, mz, D[d + 3] * 0.3) * sc;
      for (let k = 0; k < c.n; k++) sun[k] = trace(k * STRIDE, 0);
      // Scale depth by the crown's own spread, so dense and open crowns both show a lit side.
      const all = sun.slice().sort();
      const mid = Math.max(all[c.n >> 1], 1.0);
      for (let k = 0; k < c.n; k++) { const d = k * STRIDE; sun[k] = ((moved(d) ? trace(d, 33) : sun[k]) / mid) * 0.5; }
      this.lit.set(id, (L = { crown: c, key: lk, sun }));
    }
    const p = this.pools[far ? 1 : 0], n = far ? c.far : c.n;
    p.reserve(n);
    const O = p.data, n0 = p.n;
    if (this.order.length < n) this.order = new Int32Array(n * 2);
    const ex = this.eye[0] - a[o], ez = this.eye[2] - a[o + 2], hs = 1 / Math.max(sc * sp, 1e-3);
    const order = frontToBack(c, n, (ex * co - ez * si) * hs, (this.eye[1] - a[o + 1]) / Math.max(sc, 1e-3), (ex * si + ez * co) * hs, this.order);
    for (let q = 0; q < n; q++) {
      const k = order[q], d = k * STRIDE, fill = moved(d);
      if (D[d + 25] < cut && !fill) continue;
      const w = p.n++ * INST;
      for (let j = 0; j < 12; j++) O[w + j] = D[d + j];
      O[w + 12] = L.sun[k]; O[w + 13] = D[d + 32]; O[w + 14] = t; O[w + 15] = c.family;
      O[w + 16] = D[d + 12]; O[w + 17] = D[d + 13];
      O[w + 18] = 0.5 * D[d + 14] + 0.5 * Math.min(1, Math.max(0, (D[d + 11] - 0.48) / 0.52));
      O[w + 19] = Math.round(D[d + 15] * 255) + D[d + 16] / 1.6;
      for (let j = 20; j < 32; j++) O[w + j] = D[d + j - 3];
      O[w + 32] = D[d + 29]; O[w + 33] = D[d + 30]; O[w + 34] = D[d + 31];
      if (fill) {
        // A card on a shoulder faces out from the crown and darkens toward the lower lobe.
        const down = D[d + 37];
        O[w] = D[d + 33]; O[w + 1] = D[d + 34]; O[w + 2] = D[d + 35]; O[w + 3] *= 0.9;
        let nx = O[w] - c.mid[0], ny = (O[w + 1] - c.mid[1]) * 1.5 + 1, nz = O[w + 2] - c.mid[2];
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        O[w + 4] = nx; O[w + 5] = ny; O[w + 6] = nz;
        O[w + 11] = 0.8 - 0.2 * down; O[w + 18] = 0.7 - 0.3 * down;
        O[w + 19] = Math.round(Math.min(1, Math.max(0, (O[w + 1] - c.base) / (c.top - c.base))) * 255) + 0.6 / 1.6;
        O[w + 20] *= 0.5; O[w + 21] = 0.3 - down * 0.8; O[w + 22] *= 0.5; O[w + 25] *= 0.5;
        O[w + 28] = 0.9; O[w + 31] = 0;
        O[w + 32] = nx; O[w + 33] = ny * 0.5; O[w + 34] = nz;
      } else if (!D[d + 36]) for (let j = 0; j < 3; j++) O[w + j] += D[d + 33 + j] * widen;
    }
    this.stats.trees++; if (far) this.stats.far++;
    this.stats.tris += (p.n - n0) * p.tris;
    return true;
  }

  end() {
    this.stats.draws = 0;
    for (const p of this.pools) { p.commit(); if (p.n) this.stats.draws++; }
    if (this.count) this.treeTex.needsUpdate = true;
  }

  dispose() {
    for (const p of this.pools) { p.mesh.removeFromParent(); p.geo.dispose(); }
    this.treeTex.dispose(); for (const t of this.tex) t.dispose(); this.material.dispose();
  }
}
export type { Crown };
