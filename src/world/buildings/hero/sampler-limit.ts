// Keeps every hero shader variant within the 16 fragment samplers that WebGL 2 guarantees.
import * as THREE from 'three';
import { extendMaterial } from '../../../render/lighting/shared/shader';

export const MAX_SAMPLERS = 16;

const DECL = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g;
const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
/** three.js's own samplers, counted from the program parameters. */
const BUILTIN = /^(?:map|envMap|dfgLUT|lightMap|aoMap|emissiveMap|bumpMap|normalMap|roughnessMap|metalnessMap|alphaMap|spotLightMap|ltc_[12]|(?:sun|directional|spot|point)ShadowMap|specular\w+Map|diffuseRoughnessMap|sheen\w+Map|anisotropyMap)$/;

function declared(src: string) {
  const out = new Map<string, number>();
  for (const m of src.matchAll(DECL)) for (const part of m[1].split(',')) {
    const d = /^\s*(\w+)\s*(?:\[\s*(\d+)\s*\])?/.exec(part);
    if (d && !BUILTIN.test(d[1])) out.set(d[1], Number(d[2] ?? 1));
  }
  return out;
}

export interface SamplerParams { shadowMapEnabled?: boolean; [k: string]: unknown }

/** Fragment samplers a MeshStandard program binds: three.js's own plus those the hero and engine code declare. */
export function countSamplers(f: string, p: SamplerParams = {}) {
  // engine hooks live in these chunks
  const engine = ['clipping_planes_pars_fragment', 'fog_pars_fragment', 'lights_pars_begin'].map((c) => (f.includes(`#include <${c}>`) ? chunks[c] ?? '' : '')).join('\n');
  const src = f.replace(/#include <\w+>/g, ''), body = src.replace(DECL, '');
  let n = 2; // environment and BRDF table
  if (p.shadowMapEnabled !== false) {
    const counts = ['numDirLightShadows', 'numSpotLightShadows', 'numPointLightShadows', 'numSunLightShadows'].map((k) => p[k]).filter((v): v is number => typeof v === 'number');
    n += counts.length ? counts.reduce((a, b) => a + b, 0) : 1;
  }
  if (typeof p.numRectAreaLights === 'number' && p.numRectAreaLights > 0) n += 2;
  if (typeof p.numSpotLightMaps === 'number') n += p.numSpotLightMaps;
  const shared = declared(engine);
  for (const k of shared.values()) n += k;
  for (const [name, k] of declared(src)) if (!shared.has(name) && new RegExp(`\\b${name}\\b`).test(body)) n += k;
  return n;
}

/** Replaces every lookup of `name` with a constant. Leaves the shader alone when the sampler is used some other way. */
function stub(f: string, name: string, value: string) {
  const fn = `hNo_${name}`;
  const g = f.replace(new RegExp(`\\b(?:texture|textureLod|textureGrad|texture2D)\\(\\s*${name}\\s*,`, 'g'), `${fn}(`)
    .replace(new RegExp(`uniform\\s+(?:\\w+\\s+)?sampler(\\w+)\\s+${name};`), (_, t: string) => {
      const c = t === '2D' ? 'vec2' : 'vec3';
      return `vec4 ${fn}(${c} c) { return ${value}; }\nvec4 ${fn}(${c} c, float l) { return ${value}; }\nvec4 ${fn}(${c} c, vec2 a, vec2 b) { return ${value}; }`;
    });
  return new RegExp(`\\b${name}\\b`).test(g) ? f : g;
}

/**
 * Gives up lookups until the program fits: first those this material never reads (`idle`), then the least visible.
 * Returns the shader unchanged when it already fits.
 */
export function fitSamplers(f: string, p: SamplerParams, idle: readonly string[] = [], max = MAX_SAMPLERS) {
  let n = countSamplers(f, p);
  if (n <= max) return f;
  const flat = 'vec4(0.5, 0.5, 1.0, 1.0)';
  const fill: Record<string, string> = { hRelief: flat, hNrm: flat, hAtN: flat, hOrm: 'vec4(1.0, 0.6, 0.5, 1.0)', hAtO: 'vec4(1.0, 0.8, 0.0, 1.0)', hNoise: 'vec4(0.5)' };
  const order = [...idle, 'hOrm', 'hNrm'];
  // `finish` keeps its probes in `hRelief`
  if (!f.includes('uniform vec4 fCfg;')) order.push('hRelief');
  order.push('hNoise');
  for (const name of order) {
    if (n <= max) break;
    if (!fill[name] || !declared(f).has(name)) continue;
    const g = stub(f, name, fill[name]);
    if (g === f) continue;
    // without the ORM map each material keeps its average roughness
    f = name === 'hOrm' ? g.replace('  o.r = mix(1.0, o.r, calm);', '  o.g = m1.x;\n  o.r = mix(1.0, o.r, calm);') : g;
    n = countSamplers(f, p);
  }
  return f;
}

/**
 * Applies `fitSamplers` after every other extension of the material.
 * A `shared` program is known to fit, so `idle` is moot and stays out of its key; `dry` leaves the shader whole.
 */
export function limitSamplers(m: THREE.Material, idle: readonly string[] = [], mode?: () => 'own' | 'shared' | 'dry') {
  const own = `hero-samplers${idle.length ? `-${idle.join('.')}` : ''}`;
  extendMaterial(m, {
    get id() { return !mode || mode() === 'own' ? own : 'hero-samplers'; }, order: 1000,
    apply: (s) => {
      const k = mode?.() ?? 'own';
      if (k !== 'dry') s.fragmentShader = fitSamplers(s.fragmentShader, s as unknown as SamplerParams, k === 'own' ? idle : []);
    },
  });
}
