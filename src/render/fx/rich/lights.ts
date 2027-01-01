/**
 * Dedicated lights for kart lamps and effects on the high and ultra tiers. They are evaluated
 * in every lit material through a shared hook, outside the city grid's per-cell budget, and the
 * same set lights smoke and spray.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { renderKernel } from '../../../vehicles/core/renderBridge';

export const MAX_RICH_LIGHTS = 12;
export const LightKind = { Point: 0, Head: 1, Tail: 2 } as const;

// [0] count, bound radius, wetness, 0   [1] bound centre   then three vec4 per light.
const data = new Float32Array((2 + MAX_RICH_LIGHTS * 3) * 4);
export const richLightUniform: THREE.IUniform<Float32Array> = { value: data };

/** `vec4 fxRichAt(int i, vec3 p, out vec3 L)`: rgb irradiance at p, w distance. */
export const RICH_LIGHT_GLSL = /* glsl */ `
uniform vec4 uFxRich[${2 + MAX_RICH_LIGHTS * 3}];
bool fxRichNear(vec3 p) {
  vec3 d = p - uFxRich[1].xyz;
  return uFxRich[0].x > 0.5 && dot(d, d) < uFxRich[0].y * uFxRich[0].y;
}
// Same as BEAM_GLSL in lib/beam.ts.
#ifndef FX_BEAM
#define FX_BEAM
float fxBeam(vec3 rel, vec3 D) {
  float f = dot(rel, D);
  if (f <= 0.0) return 0.0;
  vec3 S = normalize(vec3(-D.z, 0.0, D.x) + vec3(1e-5, 0.0, 0.0));
  float x = dot(rel, S), y = dot(rel, cross(S, D));
  float u = x / (1.3 + f * 0.42);
  float g = f / 10.0;
  float along = smoothstep(0.0, 3.5, f) / (1.0 + g * g);
  float low = 1.0 - smoothstep(0.0, 1.6 + f * 0.12, y);
  return exp(-u * u * 1.5) * along * low * (1.0 - smoothstep(3.0, 8.0, -y));
}
#endif
vec4 fxRichAt(int i, vec3 p, out vec3 L) {
  int o = 2 + i * 3;
  vec4 A = uFxRich[o], B = uFxRich[o + 1], C = uFxRich[o + 2];
  vec3 d = A.xyz - p;
  float d2 = dot(d, d), r2 = A.w * A.w;
  L = vec3(0.0, 1.0, 0.0);
  if (d2 >= r2) return vec4(0.0);
  float dist = sqrt(max(d2, 1e-4));
  L = d / dist;
  float q = d2 / r2, win = 1.0 - q * q;
  win *= win;
  float e;
  if (B.w < 0.5) {
    e = win / (d2 + 0.8);
  } else if (B.w < 1.5) {
    // C.w brings the stored output to scene irradiance.
    e = win * fxBeam(-d, C.xyz) * C.w;
  } else {
    // Tail lamp: a broad lobe thrown backward and down.
    float w = dot(-L, C.xyz);
    e = win * (0.08 + 0.92 * smoothstep(-0.2, 0.7, w)) / (d2 + 0.25);
  }
  return vec4(B.rgb * e, dist);
}
`;

const BODY = /* glsl */ `
if (srSecondary < 0.5 && fxRichNear(srWorld) && dot(srWorldN, srWorldN) > 0.25) {
  vec3 N = normalize(srWorldN), V = normalize(cameraPosition - srWorld);
  float rough = clamp(material.roughness, 0.12, 1.0), a = rough * rough, a2 = a * a;
  float NoV = saturate(dot(N, V)) + 1e-3;
  float wet = saturate(srWetness * srWetMask) * smoothstep(0.8, 0.95, N.y);
  vec3 accD = vec3(0.0), accS = vec3(0.0);
  int n = int(uFxRich[0].x);
  for (int i = 0; i < ${MAX_RICH_LIGHTS}; i++) {
    if (i >= n) break;
    vec3 L;
    vec4 E = fxRichAt(i, srWorld, L);
    if (E.w <= 0.0) continue;
    float kind = uFxRich[3 + i * 3].w;
    float NoL = dot(N, L);
    // Headlights lie on the road and touch walls and bodies lightly.
    float nl = kind > 0.5 && kind < 1.5 ? mix(clamp(NoL, 0.0, 1.0) * 0.3, 0.85 + 0.15 * clamp(NoL * 4.0, 0.0, 1.0), smoothstep(0.55, 0.9, N.y)) * smoothstep(-0.25, 0.0, NoL) : saturate(NoL * 0.9 + 0.1);
#ifdef SR_BEAM_GAIN
    // Authored surfaces that carry their own exposure may soften the beam. Their gains were set for a harsher one.
    if (kind > 0.5 && kind < 1.5) nl *= sqrt(max(float(SR_BEAM_GAIN), 0.0));
#endif
    if (nl <= 0.0) continue;
    accD += E.rgb * nl;
    vec3 H = normalize(L + V);
    float NoH = saturate(dot(N, H)), m = 1.0 - saturate(dot(V, H));
    float fw = m * m * m * m * m;
    float dd = (NoH * a2 - NoH) * NoH + 1.0;
    float vis = 0.5 / (mix(2.0 * nl * NoV, nl + NoV, a) + 1e-4);
    vec3 F = material.specularColorBlended + (material.specularF90 - material.specularColorBlended) * fw;
    accS += E.rgb * F * (nl * min(a2 / (PI * dd * dd) * vis, 20.0) * (kind > 0.5 && kind < 1.5 ? 0.4 : 1.0));
    if (wet > 0.0 && kind != 1.0) {
      // Long reflection streaks on wet ground.
      vec2 fwd = normalize(-V.xz + vec2(1e-6, 0.0));
      vec3 side = vec3(-fwd.y, 0.0, fwd.x), tanv = vec3(fwd.x, 0.0, fwd.y);
      float wT = dot(H, tanv) / 0.45, wB = dot(H, side) / 0.07, w = 1.0 + wT * wT + wB * wB;
      float s = 1.0 / (PI * 0.45 * 0.07 * w * w) * 0.25 / max(NoV, 0.1);
      accS += E.rgb * (0.04 + 0.96 * pow(1.0 - NoV, 5.0)) * (wet * s / (1.0 + s * 0.1)) * 0.5;
    }
  }
  // Ease off on pale ground so the beam keeps its shape.
  vec3 alb = material.diffuseContribution;
  float al = dot(alb, vec3(0.333));
  reflectedLight.directDiffuse += accD * alb * RECIPROCAL_PI / (0.35 + al * 9.0);
  reflectedLight.directSpecular += accS;
}
`;

let installed = false;
export const richLightsInstalled = () => installed;

/** Must run before materials compile. Uses the indirect stage: other code expects city lighting to be the only direct hook. */
export function installRichLights() {
  const k = renderKernel;
  if (installed || !k?.addGlobalHook || !k.textureInstallers || !k.sharedUniforms) return;
  installed = true;
  k.sharedUniforms.uFxRich = richLightUniform;
  for (const fn of k.textureInstallers) fn('uFxRich', richLightUniform);
  k.addGlobalHook('indirect', 'fx-rich-lights', RICH_LIGHT_GLSL, BODY, { order: 30 });
}

export interface RichLight { x: number; y: number; z: number; r: number; g: number; b: number; range: number; kind: number; dx: number; dy: number; dz: number; score: number; scale?: number }

/** Collects lights each frame and uploads the most important ones. Colours are scene-referred. */
export class RichLights {
  private pool: RichLight[] = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, range: 1, kind: 0, dx: 0, dy: 0, dz: -1, score: 0 }));
  private n = 0;
  private held = new Set<RichLight>();
  constructor(private max = MAX_RICH_LIGHTS) {}

  /** A light that persists until removed. */
  hold(): RichLight { const l: RichLight = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, range: 6, kind: 0, dx: 0, dy: 0, dz: -1, score: 0 }; this.held.add(l); return l; }
  drop(l: RichLight) { this.held.delete(l); }
  add(kind: number, p: Vec3, r: number, g: number, b: number, range: number, d?: Vec3, scale = 1) {
    if (this.n >= this.pool.length || r + g + b <= 1e-4) return;
    const l = this.pool[this.n++];
    l.kind = kind; l.x = p.x; l.y = p.y; l.z = p.z; l.r = r; l.g = g; l.b = b; l.range = range; l.scale = scale;
    if (d) { l.dx = d.x; l.dy = d.y; l.dz = d.z; }
  }
  private list: RichLight[] = [];
  upload(cam: Vec3) {
    const list = this.list; list.length = 0;
    const take = (l: RichLight) => {
      const e = l.r + l.g + l.b;
      if (e <= 1e-4) return;
      l.score = Math.hypot(l.x - cam.x, l.y - cam.y, l.z - cam.z) - (l.kind === LightKind.Point ? 6 : 0);
      list.push(l);
    };
    for (const l of this.held) take(l);
    for (let i = 0; i < this.n; i++) take(this.pool[i]);
    list.sort((a, b) => a.score - b.score);
    const n = Math.min(list.length, this.max);
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += list[i].x; cy += list[i].y; cz += list[i].z; }
    if (n) { cx /= n; cy /= n; cz /= n; }
    let R = 0;
    for (let i = 0; i < n; i++) {
      const l = list[i], o = 8 + i * 12;
      R = Math.max(R, Math.hypot(l.x - cx, l.y - cy, l.z - cz) + l.range);
      data[o] = l.x; data[o + 1] = l.y; data[o + 2] = l.z; data[o + 3] = l.range;
      data[o + 4] = l.r; data[o + 5] = l.g; data[o + 6] = l.b; data[o + 7] = l.kind;
      data[o + 8] = l.dx; data[o + 9] = l.dy; data[o + 10] = l.dz; data[o + 11] = l.scale ?? 1;
    }
    this.n = 0;
    data[0] = n; data[1] = R; data[4] = cx; data[5] = cy; data[6] = cz;
  }
  get count() { return data[0]; }
  clear() { data[0] = 0; this.n = 0; this.held.clear(); }
}
