// Draws the set pieces through the kit's prop material, so they add no shader program.
import type * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { MAX_SAMPLERS, countSamplers, type SamplerParams } from '../../../buildings/hero/sampler-limit';
import { M, S, STRIDE, type Buf, type V } from '../../../lookdev/stretch/dress/geo';
import { Geo } from '../../geo';
import { S as K } from '../stunts/shader';

/** Surfaces of the set pieces. uv in metres. */
export const X = {
  boards: 70, deck: 71, ply: 72, galv: 73, hull: 74, tread: 76, poly: 77,
  /** Baked spectator. */
  figure: 79,
  /** Glazing; par is its glow after dark. */
  glass: 80,
  /** Gelcoat of a boat hull. */
  gel: 81,
  /** Solid timber member. */
  beam: 82,
} as const;

const B = 320;
const C = { print: B, figure: B + 1, glass: B + 2, rib: B + 3, canopy: B + 4, gel: B + 5, screen: B + 6 } as const;
const ANCHOR = `if (code > ${K.plank - 0.5}) {`;

const HEAD = /* glsl */ `
float scLine(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
`;

const body = (atlas: boolean) => /* glsl */ `
if (code > ${B - 0.5}) {
  int id = int(code) - ${B}; emode = 0;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float fp = sqrt(length(dx) * length(dy)) + 1e-4, par = vMat.w;
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, form = 0.6;
  fillK = 0.8;
  if (id == 0 || id == 6) {
    // Printed vinyl, or a lit screen.
    vec2 wq = vec2(vW.x + vW.z, vW.y);
    vec4 n = textureLod(uMacro, wq / 6.0, 0.0);
    ${atlas ? 'vec3 tex = textureGrad(scAtlas, uv, dx, dy).rgb;' : 'vec3 tex = mix(vExt.rgb, vec3(0.6), step(abs(fract(uv.y * 16.0) - 0.5), 0.12));'}
    if (id == 0) {
      alb = tex * vColor.rgb * (0.92 + 0.14 * n.r);
      rgh = 0.8; snSpec = 0.5;
      em = alb * par * uNight;
    } else {
      alb = tex * 0.25; rgh = 0.35;
      em = tex * par * mix(0.55, 1.0, uNight);
      form = 0.0;
    }
  } else if (id == 1) {
    // Spectators: matte cloth and skin.
    rgh = 0.9; snSpec = 0.3; form = 0.45;
    alb *= 1.0 + 0.12 * mac.r;
  } else if (id == 2) {
    // Glazing with a soft sky gradient and a lit cabin after dark.
    float t = fract(uv.y);
    alb = mix(vec3(0.02, 0.028, 0.034), vec3(0.07, 0.09, 0.11), t);
    rgh = 0.12; met = 0.3; form = 0.0;
    em = vec3(1.0, 0.72, 0.42) * par * uNight * (0.6 + 0.4 * t);
  } else if (id == 3) {
    // Corrugated sheet; par is the pitch.
    float p = par > 0.01 ? par : 0.2, ph = uv.x / p, k = 1.0 - smoothstep(p * 0.25, p * 0.8, fp);
    float w = sin(ph * 6.2832);
    alb *= (1.0 + 0.12 * w * k) * (0.9 + 0.2 * mac.r);
    alb = mix(alb, alb * vec3(0.75, 0.68, 0.6), smoothstep(0.6, 0.9, textureGrad(uMacro, vec2(uv.x / 3.0, uv.y / 9.0), dx / 5.0, dy / 5.0).g) * 0.4);
    bmp.x = cos(ph * 6.2832) * 0.9 * k;
  } else if (id == 4) {
    // Tensioned membrane with welded seams and soft folds. Light passes through it.
    vec4 n = textureGrad(uMacro, uv / 5.0, dx / 5.0, dy / 5.0);
    float seam = scLine((fract(uv.x / 2.4 + 0.5) - 0.5) * 2.4, 0.02, fp);
    float fold = sin(uv.x * 2.6 + uv.y * 1.3 + n.r * 5.0);
    alb *= (0.93 + 0.1 * n.r + 0.04 * fold) * (1.0 - 0.18 * seam);
    bmp = vec2(fold, n.g - 0.5) * 0.25;
    rgh = 0.85; snSpec = 0.4; form = 0.2;
    em = alb * (1.0 - smoothstep(-0.6, 0.0, up)) * 0.16 * (1.0 - uNight);
  } else {
    // Gelcoat with faint scuffs and a wet band at the waterline.
    vec4 n = textureGrad(uMacro, vec2(uv.x / 6.0, uv.y / 2.0), dx / 4.0, dy / 4.0);
    alb *= 0.94 + 0.1 * n.r;
    alb *= 1.0 - 0.12 * smoothstep(0.6, 0.9, n.g);
    float wet = 1.0 - smoothstep(0.0, 0.25, vW.y - vExt.z);
    alb *= 1.0 - 0.35 * wet;
    rgh = mix(rgh, 0.3, wet);
  }
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  snForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.8, 1.0, rim), form) * mix(1.0, ao, 0.35);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
} else `;

/** Splices the set-piece surfaces ahead of the stunt patterns. Without a spare sampler, boards fall back to plain bands. */
export function setShader(src: string, p: SamplerParams = {}): string {
  const at = src.indexOf(ANCHOR), main = src.search(/void main\s*\(\s*\)/);
  if (at < 0 || main < 0 || main > at) return src;
  // With the shared library the kit's ground samplers are compiled out.
  const live = src.includes('#define uGroundA 0') && src.includes('pbrAlbedo') ? src.replace('uniform sampler2D uGroundA, uGroundD;', '') : src;
  const atlas = countSamplers(live, p) < MAX_SAMPLERS;
  return src.slice(0, main) + (atlas ? 'uniform sampler2D scAtlas;\n' : '') + HEAD + src.slice(main, at) + body(atlas) + src.slice(at);
}

export function extendSet(m: THREE.Material, atlas: { value: THREE.Texture }) {
  extendMaterial(m, { id: 'it-stunts-c', order: 2001, uniforms: { scAtlas: atlas }, apply(s) { s.fragmentShader = setShader(s.fragmentShader, s as unknown as SamplerParams); } });
}

/** [rough, metal, code, par] for a surface of the modelling pen. */
function surface(id: number, em: number, par: number): [number, number, number, number] {
  switch (id) {
    case X.boards: case S.planks: return [0.75, 0, K.plank, 0];
    case X.beam: case M.timber: return [0.75, 0, K.plank, 1];
    case X.deck: return [0.8, 0, K.sheet, 0];
    case X.ply: return [0.75, 0, K.sheet, 0];
    case X.galv: case S.metal: return [0.5, 0.45, K.steel, 0];
    case X.hull: return [0.6, 0.15, K.steel, 0];
    case X.tread: return [0.55, 0.4, K.tread, 0];
    case X.poly: case S.gloss: return [0.5, 0, K.poly, 0];
    case X.gel: return [0.35, 0, C.gel, 0];
    case X.figure: return [0.9, 0, C.figure, 0];
    case X.glass: return [0.12, 0.3, C.glass, par];
    case S.room: return [0.12, 0.3, C.glass, 0.5];
    case M['glass-clear']: return [0.3, 0.2, K.steel, 0];
    case S.rubber: return [0.85, 0, K.rubber, 0];
    case S.cloth: return [0.85, 0, C.canopy, 0];
    case S.hazard: return [0.6, 0, K.hazard, 0.5];
    case S.glow: return [0.3, 0, K.lamp, Math.min(2.5, em * 0.35)];
    case S.atlas: return [0.8, 0, C.print, em];
    case S.screen: return par > 0.5 ? [0.8, 0, C.print, em] : [0.35, 0, C.screen, em];
    case M.concrete: return [0.88, 0, K.concrete, 6];
    case M.corrugated: return [0.6, 0.15, C.rib, 0.22];
    case M.louvre: return [0.6, 0.2, K.grate, 0];
    case M['steel-dark']: return [0.6, 0.25, K.steel, 0];
    case S.flat: return [Math.max(0.5, par), 0, K.poly, 0];
    default: return [0.6, 0.1, K.steel, 0];
  }
}

export interface Light { p: V; r: number; k: number }

/** Append a pen buffer to kit geometry. `water` is the water level, or -1000 on land. */
export function toKit(b: Buf, out: Geo, water: number, seed: number, lights: readonly Light[]) {
  const a = b.a, base = out.count;
  const cache = new Map<string, number[]>();
  for (let i = 0; i < b.n; i++) {
    const o = i * STRIDE, id = a[o + 12], em = a[o + 13], par = a[o + 14];
    const key = `${id}|${em}|${par}`;
    let m = cache.get(key); if (!m) cache.set(key, (m = surface(id, em, par)));
    const p: V = [a[o], a[o + 1], a[o + 2]], n: V = [a[o + 3], a[o + 4], a[o + 5]];
    const print = m[2] === C.print || m[2] === C.screen;
    const v = out.raw(p, n, a[o + 6], a[o + 7], [a[o + 8], a[o + 9], a[o + 10]], m, print ? [0.05, 0.1, 0.2, 0] : [0, 0, water, seed], a[o + 11]);
    let e = 0;
    for (const l of lights) {
      const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 >= r2) continue;
      const ndl = (dx * n[0] + dy * n[1] + dz * n[2]) / (Math.sqrt(d2) || 1);
      e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.15 + 0.85 * Math.max(0, (ndl + 0.2) / 1.2));
    }
    out.lit.a[v * 2] = 2.4 * (1 - Math.exp(-e * 0.8));
  }
  for (let i = 0; i < b.ni; i++) out.idx.push(base + b.idx[i]);
}
