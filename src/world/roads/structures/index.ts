import * as THREE from 'three';
import type { ChannelMaterial, LayerHost, LayerView } from '../kit/layer';
import { SURFACES, SURFACE_NAMES } from '../kit/surfaces';
import { COFFER_M, DOWN_M, SCALLOP_M, WASH } from './wash';

type Src = THREE.WebGLProgramParametersWithUniforms;
const f1 = (v: number) => v.toFixed(3);

const VARY = /* glsl */ `
varying vec4 vSwL;
varying vec3 vSwUv;
flat varying float vSwMode;
`;
const VERT_PARS = /* glsl */ `${VARY}
vec2 swSurf;
const vec3 SW_PAL[${WASH.length}] = vec3[${WASH.length}](${WASH.map((c) => `vec3(${c.map(f1).join(',')})`).join(',')});
`;
const VERT_MAIN = /* glsl */ `
{
  int swC = int(surf.x + 0.5);
  swSurf = vec2(float(swC & 127), 0.0);
  vSwL = vec4(SW_PAL[(swC >> 7) & 15], surf.y);
  vSwMode = float(swC >> 11);
  vSwUv = vec3(uv, color.a);
}
`;
const FRAG_PARS = /* glsl */ `${VARY}
uniform float swNight;
uniform float swWater;
float swHash(vec2 p) { p = mod(p, 509.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float swNoise(vec2 p) { vec2 i = mod(floor(p), 251.0), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(swHash(i), swHash(i + vec2(1, 0)), f.x), mix(swHash(i + vec2(0, 1)), swHash(i + vec2(1, 1)), f.x), f.y); }
// coverage of a line of half width w at distance d, filtered by the pixel footprint
float swLine(float d, float w, float fp) { return (1.0 - smoothstep(w, w + fp, d)) * min(1.0, (2.0 * w + 0.004) / (fp + 2.0 * w)); }
`;

/** Runs after the base surface is resolved. */
const fragMain = (ao: string, gain: number, lean = false) => /* glsl */ `
{
  int mode = int(vSwMode + 0.5);
  float on = smoothstep(0.08, 0.6, swNight);
  mat3 toW = transpose(mat3(viewMatrix));
  vec3 vp = -vViewPosition;
  vec3 N = toW * nonPerturbedNormal;
  vec3 W = toW * (vp - viewMatrix[3].xyz);
  float fp = sqrt(length(dFdx(vp)) * length(dFdy(vp))) + 1e-4;
  bool level = abs(N.y) > 0.75;
  vec2 wall = level ? W.xz : vec2(dot(W.xz, normalize(vec2(-N.z, N.x) + 1e-5)), W.y);
  vec3 alb = diffuseColor.rgb;
  float k = vSwL.a * vSwL.a;${lean ? '' : `
  // view-space direction of increasing u
  vec3 du = dFdx(vp) * dFdx(vSwUv.x) + dFdy(vp) * dFdy(vSwUv.x);
  du = du / (length(du) + 1e-8);`}
  if (mode == 5) {
    diffuseColor.rgb = vec3(0.32);
    totalEmissiveRadiance += vSwL.rgb * (vSwL.a * on * ${lean ? '0.98' : '(0.88 + 0.2 * swNoise(W.xz * 0.15))'} * ${(gain * 2).toFixed(3)});
  } else {
    if (mode == 4 || mode == 10 || mode == 13 || mode == 15) {
      // project on the true face so stretched mounds do not smear
      vec3 an = abs(toW * cross(dFdx(vp), dFdy(vp)));
      vec2 q = an.y > max(an.x, an.z) ? W.xz : (an.x > an.z ? vec2(W.z, W.y) : vec2(W.x, W.y));
      vec2 r = vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8);
      float clump = swNoise(r * 1.9) * 0.55 + swNoise(q * 5.1 + 3.1) * 0.45;
      float mid = 1.0 - smoothstep(0.05, 0.2, fp);
      float near = 1.0 - smoothstep(0.02, 0.08, fp);
      float tuft = mix(0.5, swNoise(r * 9.0), mid);
      float leaf = mix(0.5, swNoise(q * 19.0) * 0.55 + swNoise(r * 37.0) * 0.45, near);
      float cover = smoothstep(0.4, 0.66, clump);
      float bloom = mix(cover * 0.7, smoothstep(-0.05, 0.08, cover * 0.8 + (tuft - 0.5) * 0.7 + (leaf - 0.5) * 1.1 - 0.4), mid);
      vec3 fl = mix(vec3(0.2, 0.06, 0.11), vec3(0.27, 0.1, 0.16), swNoise(q * 0.45));
      normal = nonPerturbedNormal; roughnessFactor = 0.9;
      alb = mix(vec3(0.04, 0.075, 0.02), fl, bloom) * (0.5 + leaf) * (0.7 + 0.6 * tuft);
      if (mode == 13) {
        // small clusters of muted mauve among the leaves
        float close = 1.0 - smoothstep(0.06, 0.25, fp);
        float patchy = smoothstep(0.35, 0.75, swNoise(q * 0.5 + 5.0));
        float dots = swNoise(r * 7.0 + 2.0) * 0.6 + swNoise(q * 13.0) * 0.4;
        float share = 0.12 + 0.3 * patchy;
        float fl2 = mix(share, smoothstep(0.0, 0.08, dots - (0.72 - 0.3 * patchy)), close);
        vec3 mauve = mix(vec3(0.2, 0.1, 0.16), vec3(0.27, 0.14, 0.21), swNoise(q * 1.3));
        alb = mix(vec3(0.05, 0.085, 0.03), mauve, fl2) * (0.65 + 0.7 * leaf) * (0.75 + 0.5 * tuft);
      }
      if (mode == 15) {
        float bias = 0.32;
        float fine = mix(0.5, leaf, 0.5);
        float full = mix(0.4, smoothstep(-0.15, 0.15, cover * 0.6 + (tuft - 0.5) * 0.7 + (fine - 0.5) * 1.2 - bias), mid);
        vec3 bract = mix(vec3(0.26, 0.07, 0.05), vec3(0.36, 0.1, 0.16), swNoise(q * 0.6 + 1.0));
        alb = mix(vec3(0.05, 0.1, 0.025), bract, full) * (0.6 + 0.8 * fine) * (0.7 + 0.6 * tuft);
      }
      if (mode == 10) {
        float dots = mix(0.22, smoothstep(0.58, 0.66, swNoise(r * 8.0 + 7.0) * 0.7 + clump * 0.3), mid);
        alb = mix(vec3(0.045, 0.085, 0.022), vec3(0.42, 0.09, 0.035), dots) * (0.5 + leaf) * (0.65 + 0.7 * tuft);
      }
    } else if (mode == 11 || mode == 14 || mode == 17 || mode == 18) {
      vec2 q = level ? W.xz : wall;
      float occ = vSwUv.z;
      // legs in lifts, girders and coffers in segments, footings in wide pours
      float pitch = mode == 11 ? 1.8 : mode == 18 ? 5.0 : 3.3;
      float seg = vSwUv.x / pitch;
      float jd = abs(fract(seg + 0.5) - 0.5) * pitch;
      // each pour differs a little in tone, warmth and sheen
      vec2 pour = vec2(floor(seg), float(mode));
      float h1 = swHash(pour + 4.0), h2 = swHash(pour + 17.0);
      float broad = swNoise(q * vec2(0.09, 0.13) + 2.0);
      alb *= (0.92 + 0.12 * broad) * (0.95 + 0.09 * h1);
      alb *= mix(vec3(1.02, 1.0, 0.96), vec3(0.98, 1.0, 1.02), h2);
      roughnessFactor = 0.65 + 0.25 * h2;
      alb *= 1.0 - (mode == 11 ? 0.3 : 0.4) * swLine(jd, 0.018, fp);
      float dirt = 0.0;
      if (mode == 17 && !level) {
        // light runoff hangs from the shedding edge, heavier in some bays than others
        float len = 0.2 + 1.8 * swNoise(vec2(vSwUv.x * 2.2, 3.0)) * swNoise(vec2(vSwUv.x * 0.15, 8.0));
        float streak = mix(0.5, swNoise(vec2(vSwUv.x * 9.0, vSwUv.y * 0.7)), 1.0 - smoothstep(0.04, 0.15, fp));
        dirt = 0.7 * (1.0 - smoothstep(len * 0.3, len, vSwUv.y)) * (0.35 + 0.65 * streak);
      } else if (mode == 14) {
        float cell = floor(vSwUv.y / 32.0), across = vSwUv.y - cell * 32.0 - 1.0, width = cell / 8.0;
        float along = abs(fract(vSwUv.x / ${f1(COFFER_M)} + 0.5) - 0.5) * ${f1(COFFER_M)};
        float edge = max(0.0, min(min(across, width - across), along) - 0.3);
        occ = mix(0.15, 0.85, smoothstep(0.0, 2.2, edge));
      } else if (mode == 11) {
        dirt = smoothstep(0.6, 0.95, swNoise(vec2(vSwUv.y * 2.0 + q.x * 0.1, vSwUv.x * 0.2))) * 0.4;
      }
      alb = mix(alb, alb * vec3(0.72, 0.69, 0.64), dirt);
      roughnessFactor = mix(roughnessFactor, 0.95, dirt);
      if (mode == 18 && !level) {
        float h = W.y - swWater + (swNoise(vec2(wall.x * 1.3, 2.0)) - 0.5) * 0.5;
        float damp = 1.0 - smoothstep(0.5, 1.3, h), tide = 1.0 - smoothstep(0.3, 0.6, h);
        alb = mix(alb, alb * vec3(0.62, 0.6, 0.52), damp);
        alb = mix(alb, vec3(0.07, 0.07, 0.05) * (0.7 + 0.6 * broad), tide * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.45, tide);
      }
      ${lean ? '' : `// bevel the joints so they catch light
      float bevel = (1.0 - smoothstep(0.02, 0.1, jd)) * (1.0 - smoothstep(0.03, 0.1, fp));
      normal = normalize(normal + du * (sign(fract(seg + 0.5) - 0.5) * bevel * 0.4));`}
      if (N.y < -0.5) alb *= 0.9;
      // the coffers keep their depth whatever lights them
      alb *= mix(0.3, 1.0, occ);
    } else if (mode == 12 || mode == 16) {
      vec2 cell = mode == 12 ? (level ? vec2(2.4, 1.3) : vec2(2.4, 0.8)) : level ? vec2(1.2, 1.2) : vec2(1.2, 0.8), g = vSwUv.xy / cell;
      vec2 d = abs(fract(g + 0.5) - 0.5) * cell;
      alb *= (1.0 - 0.35 * swLine(min(d.x, d.y), 0.01, fp)) * (0.96 + 0.06 * swHash(floor(g) + 3.0));
      alb *= 0.93 + 0.1 * swNoise(wall * 0.3 + 4.0);
      roughnessFactor = 0.55;
      if (mode == 12) {
        float ph = swHash(floor(g) + 11.0);
        alb *= (0.93 + 0.12 * ph) * (1.0 - 0.25 * swLine(min(d.x, d.y), 0.015, fp));
        roughnessFactor = 0.35 + 0.35 * ph;
        alb *= mix(0.4, 1.0, vSwUv.z);
      }
      if (mode == 16) {
        vec2 e = vec2((fract(vSwUv.x / ${f1(DOWN_M)}) - 0.5) * ${f1(DOWN_M)}, vSwUv.y);
        float pool = exp(-dot(e, e) / 0.4);
        k *= 0.03 + 1.8 * mix(pool, 0.1, smoothstep(0.5, 1.5, fp));
      }
    } else if (mode >= 7) {
      float broad = swNoise(wall * vec2(0.13, 0.21) + 3.0);
      float mottle = swNoise(wall * 1.7 + 11.0);
      alb *= (0.88 + 0.18 * broad) * (0.95 + 0.1 * mottle);
      roughnessFactor = clamp(roughnessFactor + 0.1 + 0.2 * (mottle - 0.5) + 0.15 * (broad - 0.5), 0.3, 1.0);
      if (mode == 7) {
        float u = fract(vSwUv.x / 0.5);
        float seam = swLine(min(u, 1.0 - u) * 0.5, 0.012, fp);
        float sheet = swHash(vec2(floor(vSwUv.x / 0.5), 1.0));
        alb *= (1.0 - 0.4 * seam) * (0.93 + 0.12 * sheet);
        roughnessFactor = clamp(roughnessFactor + 0.12 * (sheet - 0.5), 0.3, 1.0);
        alb = mix(alb, alb * vec3(0.74, 0.71, 0.66), smoothstep(0.45, 0.95, swNoise(vec2(vSwUv.x * 3.0, vSwUv.y * 0.4))));
      } else if (mode == 8) {
        float jd = abs(fract(vSwUv.x / 2.5 + 0.5) - 0.5) * 2.5;
        alb *= (1.0 - 0.35 * swLine(jd, 0.01, fp)) * (0.95 + 0.08 * swHash(vec2(floor(vSwUv.x / 2.5), 5.0)));
        alb *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.12, jd)) * mottle;
        if (!level) alb = mix(alb, alb * vec3(0.7, 0.67, 0.62), smoothstep(0.5, 0.95, swNoise(vec2(wall.x * 4.0, wall.y * 0.5)) * 0.7 + swNoise(vec2(wall.x * 13.0, wall.y * 1.2)) * 0.3) * 0.8);
      } else {
        float u = abs(fract(vSwUv.x / 0.16) - 0.5) * 0.16;
        float gap = mix(smoothstep(0.025, 0.025 + fp, u), 0.62, smoothstep(0.03, 0.1, fp));
        alb *= mix(1.0, 0.42, gap);
        k *= mix(1.0, 0.4, gap);
      }
    } else if (mode == 0) {${lean ? '' : `
      alb *= 0.93 + 0.12 * swNoise(wall * 0.9 + 5.0);
      roughnessFactor = clamp(roughnessFactor + 0.08 + 0.16 * (swNoise(wall * 2.3) - 0.5), 0.25, 1.0);`}
    } else {
      float broad = swNoise(wall * vec2(0.11, 0.17) + 7.0);
      alb *= 0.86 + 0.26 * broad;
      if (mode == 2) {
        float u = vSwUv.x / 4.0;
        alb *= 0.93 + 0.12 * swHash(vec2(floor(u), 3.0));
        alb *= 1.0 - 0.55 * swLine(abs(fract(u + 0.5) - 0.5) * 4.0, 0.008, fp);
        float grime = clamp((1.0 - vSwUv.z) * 2.2 + (swNoise(wall * vec2(0.7, 3.0)) - 0.5) * 0.6, 0.0, 1.0) * step(vSwUv.z, 0.97);
        alb = mix(alb, alb * vec3(0.5, 0.47, 0.43), grime * 0.8);
        if (!level) alb *= 1.0 - 0.22 * smoothstep(0.55, 0.9, swNoise(vec2(wall.x * 5.0, wall.y * 0.8)));
      } else {
        // formwork panels with tie holes
        vec2 cell = vec2(2.4, 1.2), g = (level ? vSwUv.xy : wall) / cell;
        vec2 d = abs(fract(g + 0.5) - 0.5) * cell;
        alb *= 0.95 + 0.1 * swHash(floor(g));
        alb *= 1.0 - 0.3 * swLine(min(d.x, d.y), 0.006, fp);
        if (!level) {
          vec2 hole = (fract(g * vec2(4.0, 2.0)) - 0.5) * cell / vec2(4.0, 2.0);
          alb *= 1.0 - 0.4 * (1.0 - smoothstep(0.015, 0.015 + fp, length(hole))) * (1.0 - smoothstep(0.01, 0.04, fp));
          float s = swNoise(vec2(wall.x * 2.3, wall.y * 0.16)) * 0.65 + swNoise(vec2(wall.x * 9.0, wall.y * 0.5)) * 0.35;
          alb = mix(alb, alb * vec3(0.56, 0.54, 0.5), smoothstep(0.48, 0.85, s) * (0.5 + 0.5 * broad));
        } else if (N.y < 0.0) {
          alb *= 0.8 + 0.3 * swNoise(wall * 0.6);
        }
      }
      if (mode == 3) {
        float h = W.y - swWater + (swNoise(wall * vec2(0.8, 2.0)) - 0.5) * 0.35;
        float damp = 1.0 - smoothstep(0.45, 1.0, h), tide = 1.0 - smoothstep(0.25, 0.5, h);
        alb *= mix(1.0, 0.7, damp);
        alb = mix(alb, vec3(0.045, 0.048, 0.03) * (0.7 + 0.6 * broad), tide * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.45, tide);
      }
      if (mode == 6) {
        float x = abs(fract(vSwUv.x / ${f1(SCALLOP_M)}) - 0.5) * 2.0;
        float spread = mix(0.25, 0.9, 1.0 - clamp(vSwL.a, 0.0, 1.0));
        k *= mix(1.9 * exp(-x * x / (spread * spread)) + 0.15, 0.8, smoothstep(0.4, 1.2, fp));
      }
    }
    diffuseColor.rgb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.88);
    totalEmissiveRadiance += vSwL.rgb * alb * (k * on * ${gain.toFixed(3)} * mix(0.6, 1.0, ${ao}));
  }
}
`;

const after = (src: string, chunk: string, add: string) => src.replace(`#include <${chunk}>`, () => `#include <${chunk}>\n${add}\n`);
const before = (src: string, chunk: string, add: string) => src.replace(`#include <${chunk}>`, () => `\n${add}\n#include <${chunk}>`);

/** The shared uber shader with our decoding in front and our finish behind it; null when its layout is unfamiliar. */
function derive(sh: Src, gain: number, lean = false): { v: string; f: string } | null {
  const decl = 'attribute vec2 surf;', anchor = '#include <lights_physical_fragment>';
  if (!sh.vertexShader.includes(decl) || !sh.fragmentShader.includes(anchor) || !/float rdAO/.test(sh.fragmentShader)) return null;
  const v = sh.vertexShader.replace(/\bsurf\b/g, 'swSurf').replace('attribute vec2 swSurf;', decl + VERT_PARS);
  return { v: after(v, 'begin_vertex', VERT_MAIN), f: before(after(sh.fragmentShader, 'common', FRAG_PARS), 'lights_physical_fragment', fragMain('rdAO', gain, lean)) };
}

function washed(host: LayerHost): ChannelMaterial {
  const u = { swNight: host.shared.uniforms.rdNight, swWater: host.shared.uniforms.rdWaterY ?? { value: 1 } };
  const gain = host.materials ? 0.55 : 2.0, lean = host.quality !== 'high' && host.quality !== 'ultra';
  const base = host.shared.solid.material as THREE.MeshStandardMaterial;
  const probe = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as Src;
  let ok = false;
  try { if (base.isMeshStandardMaterial && base.vertexColors) { base.onBeforeCompile(probe, host.renderer as THREE.WebGLRenderer); ok = !!derive(probe, gain); } } catch { ok = false; }

  if (ok) {
    const m = base.clone();
    m.name = 'roads-structures';
    m.defines = { ...base.defines };
    m.userData = { ...base.userData, shared: true };
    m.onBeforeCompile = (sh, r) => {
      base.onBeforeCompile(sh, r);
      const d = derive(sh, gain, lean);
      if (!d) return;
      Object.assign(sh.uniforms, u);
      sh.vertexShader = d.v; sh.fragmentShader = d.f;
    };
    m.customProgramCacheKey = () => base.customProgramCacheKey() + (lean ? '|roads-structures-6l' : '|roads-structures-6');
    return { material: m, castShadow: true, receiveShadow: true };
  }

  // Stand-in without the shared textures.
  const table = SURFACE_NAMES.map((n) => { const c = new THREE.Color(SURFACES[n].color); return `vec3(${f1(c.r)},${f1(c.g)},${f1(c.b)})`; }).join(',');
  const patch = (sh: Src) => {
    if (sh.fragmentShader.includes('swNight')) return;
    Object.assign(sh.uniforms, u);
    sh.vertexShader = after(after(sh.vertexShader, 'common', `attribute vec2 surf; attribute vec4 color; varying vec4 vSwC; const vec3 SW_BASE[${SURFACE_NAMES.length}] = vec3[${SURFACE_NAMES.length}](${table});${VERT_PARS}`),
      'begin_vertex', `${VERT_MAIN}\nvSwC = vec4(color.rgb * SW_BASE[int(swSurf.x)], color.a);`);
    let f = after(sh.fragmentShader, 'common', `varying vec4 vSwC;${FRAG_PARS}`);
    f = after(f, 'color_fragment', 'diffuseColor.rgb *= vSwC.rgb * mix(0.55, 1.0, vSwC.a);');
    sh.fragmentShader = before(f, 'lights_physical_fragment', fragMain('vSwC.a', gain, lean));
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.name = 'roads-structures';
  m.onBeforeCompile = patch;
  m.customProgramCacheKey = () => (lean ? 'roads-structures-6lf' : 'roads-structures-6f');
  const out = host.shared.adopt(m, { wettable: 0.6 });
  const prev = out.onBeforeCompile;
  if (prev !== patch) {
    const key = out.customProgramCacheKey.bind(out);
    out.onBeforeCompile = (sh, r) => { prev.call(out, sh, r); patch(sh); };
    out.customProgramCacheKey = () => key() + (lean ? '|roads-structures-6lf' : '|roads-structures-6f');
  }
  return { material: out, castShadow: true, receiveShadow: true };
}

const view: LayerView = { material: (_c, host) => washed(host) };
export default view;
