/** Shading of the floodlit bough trees. Light and occlusion were baked per vertex; this only combines them. */
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../render/lighting/shared';
import { TONE_GLSL, type Tone } from '../../../render/lighting/photo/shade/tone';

/** Levels are display-linear luminance. */
export interface NightLook {
  /** Sky and city glow in the crown. */ amb: number;
  /** Floodlight on a fully exposed bough. */ flood: number;
  /** Exponent on the baked floodlight; higher keeps it to the outer boughs. */ falloff: number;
  /** Glow and floodlight on bark. */ barkAmb: number; barkFlood: number;
  /** Contrast of leaf detail, and of the relief inside each bough, in stops. */ detail: number; relief: number;
  /** Saturation of the greens. */ sat: number;
  /** Share of floodlight left on trees far from the track. */ far: number;
  /** Metres from the track edge over which floodlight fades. */ reach: number;
  /** Exponent on each tree's share of the rig's light; higher spreads trees further apart. */ spread: number;
  /** How much neighbouring trees differ in the light they get, in stops. */ beat: number;
  /** Share of a crown's light that gathers on the part nearest its lamp. */ pool: number;
}

const LIT: NightLook = { amb: 0.009, flood: 0.5, falloff: 1.7, barkAmb: 0.011, barkFlood: 0.15, detail: 0.95, relief: 1.8, sat: 1.0, far: 0.07, reach: 45, spread: 1.3, beat: 0.8, pool: 0.75 };
export const LOOKS: Record<string, NightLook> = {
  lit: LIT,
  deep: { ...LIT, amb: 0.008, flood: 0.55, falloff: 2.0, far: 0.05, reach: 38, spread: 1.6, beat: 1.1, pool: 0.9 },
  soft: { ...LIT, amb: 0.01, flood: 0.4, falloff: 1.6, barkFlood: 0.13, far: 0.1, reach: 55, spread: 1.0, beat: 0.5, pool: 0.55 },
};

const COMMON = /* glsl */ `
uniform vec4 nfK; // amb, flood, falloff, sat
uniform vec4 nfW; // bark amb, bark flood, detail, relief
uniform float nfPool;
varying vec2 vU; varying vec4 vA; varying vec3 vL; varying vec2 vR; varying vec4 vFog; varying vec3 vT0; varying vec3 vT1;
const vec3 G0 = vec3(0.82, 1.12, 0.42) * 0.01;
`;

/** Per-tree values read from a table by the index in `nfP.w`, for meshes that merge many trees. */
const TABLE = `attribute vec4 nfP; attribute vec2 nfU; attribute vec4 nfL; attribute vec4 nfR;
uniform highp sampler2D nfTrees;
vec4 nfA, nfB, nfC, nfD;
void nfTree() { int i = int(nfP.w + 0.5); nfA = texelFetch(nfTrees, ivec2(0, i), 0); nfB = texelFetch(nfTrees, ivec2(1, i), 0); nfC = texelFetch(nfTrees, ivec2(2, i), 0); nfD = texelFetch(nfTrees, ivec2(3, i), 0); }`;
const EACH = `attribute vec4 nfP; attribute vec2 nfU; attribute vec4 nfL; attribute vec4 nfR;
// Per tree: position and scale; cos, sin, spread, lift; flood, tone, hue, phase; centre and radius of the pool of light.
attribute vec4 nfA; attribute vec4 nfB; attribute vec4 nfC; attribute vec4 nfD;`;

// Hand-set trees, marked by a negative pool radius, each take an outline and inner shade of their own.
const HAND = `uniform vec4 nfH; // saturation, falloff, how far the outline strays, depth of inner shade
uniform vec2 nfS; // crown radius and top in model metres
float nfWave(vec3 q, float s) {
  return sin(q.x * 1.7 + s * 6.3 + q.y * 1.1) * sin(q.z * 1.5 - s * 4.1 + q.y * 1.3) + 0.5 * sin(q.x * 3.1 - q.z * 2.7 + q.y * 2.9 + s * 9.7);
}`;
const HAND_BEND = `  bool hand = nfD.w < 0.0;
  float hSeed = fract(abs(nfC.w) * 7.31 + nfC.y * 3.7), hH = clamp((p.y - nfM.y) / max(nfS.y - nfM.y, 1.0), 0.0, 1.0);
  vec3 hQ = vec3(p.x / nfS.x, hH * 2.0 - 1.0, p.z / nfS.x);
  if (hand) {
    float stray = nfH.z * (0.7 + 0.6 * fract(hSeed * 13.7)), on = smoothstep(nfM.y * 0.7, nfM.y + 1.5, p.y);
    float a = atan(p.z, p.x + 1e-4), s = hSeed * 6.2832;
    p.xz *= 1.0 + stray * (0.6 * sin(a * 2.0 + s + hH * 2.0) + 0.4 * sin(a * 3.0 - s * 1.7 - hH * 3.0)) * on;
    p.y += stray * 0.5 * nfS.x * sin(a + s * 2.3) * hH * min(length(hQ.xz), 1.0);
    p.z += (fract(hSeed * 29.3) - 0.5) * 1.2 * nfH.z * nfS.x * (0.35 * up + 0.65 * hH);
  }
`;
const HAND_SHADE = `    if (hand) {
      float core = mix(1.0, 0.35 + 0.95 * smoothstep(0.05, 0.85, ao), nfH.w), patchy = nfWave(hQ, hSeed) * nfH.w;
      vA.rgb *= core;
      vL *= core * (1.0 + 0.3 * patchy) * vec3(1.0 + 0.1 * patchy, 1.0, 1.0 - 0.12 * patchy);
    }
`;

const vert = (table: boolean) => /* glsl */ `${fogGlsl()}
${TONE_GLSL}
${COMMON}
${table ? TABLE : EACH}
uniform vec4 nfM; // extent, clear height, time, sway
${table ? '' : HAND}
const vec3 LO = vec3(0.66, 1.14, 0.5), HI = vec3(0.84, 1.14, 0.36), WOOD = vec3(1.2, 0.97, 0.78);
vec3 toScene(vec3 c) { return psUntone(c) * psToneD.y; }
void main() {
${table ? '  nfTree();\n' : ''}  vec3 p = nfP.xyz * nfM.x;
  float wood = nfL.w;
  // Foliage over the track is lifted clear of it; the trunk stretches to follow.
  float up = smoothstep(0.0, nfM.y, p.y);
  p.y += nfB.w / nfA.w * up;
${table ? '' : HAND_BEND}  p.xz *= vec2(nfB.z, nfB.z * sign(nfC.w));
  vec2 r = vec2(p.x * nfB.x - p.z * nfB.y, p.x * nfB.y + p.z * nfB.x);
  vec3 w = nfA.xyz + vec3(r.x, p.y, r.y) * nfA.w;
  float ph = abs(nfC.w) * 6.2832;
  w.xz += vec2(sin(nfM.z * 1.1 + ph + p.y * 0.3), cos(nfM.z * 0.9 + ph * 1.7 + p.x * 0.5)) * nfM.w * up * up * (1.0 - 0.7 * wood);
  float fl = nfL.x, ao = nfL.y, tv = nfL.z * 2.0 * nfC.y;
  // Light gathers on the part of the crown nearest its lamp and fades faster above it.
  vec3 off = (w - nfD.xyz) / ${table ? 'nfD.w' : 'abs(nfD.w)'}; off.y *= off.y > 0.0 ? 1.5 : 0.9;
  float got = nfC.x * (1.0 - nfPool + nfPool * 1.5 * exp(-dot(off, off) * 1.2));
  if (wood > 0.5) {
    vA = vec4(WOOD * nfW.x * (0.4 + 0.6 * ao) * tv, 1.0); vL = WOOD * nfW.y * fl * got * tv;
  } else {
    float h = nfR.z + nfC.z;
    vec3 drift = vec3(1.0 + 0.12 * h, 1.0, 1.0 - 0.14 * h);
${table ? '' : '    float sat = hand ? nfH.x : nfK.w, fall = hand ? nfH.y : nfK.z;\n'}    vA = vec4(mix(vec3(1.0), LO * drift, ${table ? 'nfK.w' : 'sat'}) * nfK.x * (0.25 + 1.2 * ao * sqrt(ao)) * tv, 0.0);
    vL = mix(vec3(1.0), HI * drift, ${table ? 'nfK.w' : 'sat'}) * nfK.y * pow(fl, ${table ? 'nfK.z' : 'fall'}) * got * tv;
${table ? '' : HAND_SHADE}  }
  vR = nfR.xy;
  // A power curve fitted to the tone mapping at two levels.
  vec3 s0 = toScene(G0), s1 = toScene(G0 * 16.0);
  vT0 = s0 / G0;
  vT1 = log2(max(s1, 1e-6) / max(s0, 1e-6)) / 4.0;
  vU = nfU;
  vFog.rgb = srApplyFog(vec3(0.0), w); vFog.a = srApplyFog(vec3(1.0), w).g - vFog.g;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const ONE = 'uniform sampler2D nfMap; uniform vec2 nfSize;\nvec4 nfTap(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(nfMap, uv, dx, dy); }';
// Detail and coverage in one compressed texture, the two relief channels in another.
const TWO = 'uniform sampler2D nfMap; uniform sampler2D nfRelief; uniform vec2 nfSize;\nvec4 nfTap(vec2 uv, vec2 dx, vec2 dy) { vec2 a = textureGrad(nfMap, uv, dx, dy).rg; return vec4(a.r, textureGrad(nfRelief, uv, dx, dy).rg, a.g); }';
const frag = (split: boolean) => /* glsl */ `${COMMON}
${split ? TWO : ONE}
void main() {
  float leaf = 1.0 - step(0.5, vA.w);
  // Bark tiles inside the bottom row of the atlas.
  vec2 b = vU * 20.0, k = vec2(0.25, 0.2);
  vec2 uv = leaf > 0.5 ? vU : vec2(0.25, 0.8) + fract(b) * k;
  vec2 g = leaf > 0.5 ? vU : b * k;
  vec2 dx = dFdx(g), dy = dFdy(g);
  vec4 t = nfTap(uv, dx, dy);
  // Keep coverage as the boughs shrink into their mips.
  vec2 ex = dx * nfSize, ey = dy * nfSize;
  float lod = max(0.0, 0.5 * log2(max(dot(ex, ex), dot(ey, ey))));
  if (leaf > 0.5 && t.a * (1.0 + 0.14 * lod) < 0.5) discard;
  float boost = 1.0 + 0.15 * min(lod, 4.0);
  float det = (t.r - 0.5) * 6.0 * mix(1.1 * boost, nfW.z * boost, leaf);
  float rel = exp2(clamp(dot(t.gb * 2.0 - 1.0, vR) * nfW.w * boost, -2.5, 2.5));
  vec3 c = (vA.rgb + vL * rel) * exp2(det);
  c = c / (1.0 + c * 1.5);
  vec3 s = G0 * vT0 * exp2(log2(max(c, 1e-5) / G0) * vT1);
  gl_FragColor = vec4(s * vFog.a + vFog.rgb, 1.0);
}`;

/** `relief` holds the relief channels of a split atlas; `trees` is a table of per-tree values, one row each. */
export function nightMaterial(map: THREE.Texture, width: number, height: number, tone: Tone, relief: THREE.Texture | null = null, trees: THREE.Texture | null = null) {
  const shared = { nfMap: { value: map }, ...(relief ? { nfRelief: { value: relief } } : {}), ...(trees ? { nfTrees: { value: trees } } : {}), nfSize: { value: new THREE.Vector2(width, height) }, nfK: { value: new THREE.Vector4() }, nfW: { value: new THREE.Vector4() }, nfPool: { value: 0 }, nfH: { value: new THREE.Vector4(1, 2, 0, 0) } };
  const vs = vert(!!trees), fs = frag(!!relief);
  return {
    set(l: NightLook) { shared.nfK.value.set(l.amb, l.flood, l.falloff, l.sat); shared.nfW.value.set(l.barkAmb, l.barkFlood, l.detail, l.relief); shared.nfPool.value = l.pool; },
    /** Shading of hand-set trees. */
    hand(sat: number, falloff: number, stray: number, core: number) { shared.nfH.value.set(sat, falloff, stray, core); },
    /** One material per model; all share a program. `crown` is the model's radius and top. */
    make(ext: number, clear: number, time: { value: THREE.Vector4 }, crown?: [number, number]) {
      time.value.set(ext, clear, 0, 0.06);
      return new THREE.ShaderMaterial({ name: 'nightbough-trees', uniforms: bindSharedUniforms({ ...tone.uniforms, ...shared, nfM: time, nfS: { value: new THREE.Vector2(...(crown ?? [5, 15])) } }), vertexShader: vs, fragmentShader: fs, side: THREE.DoubleSide });
    },
  };
}
