import { duskLive } from '../../../render/lighting/step/dusk-live/api';
// Shared finish for authored stretches: baked occlusion, lived-in surfaces, scanned ground, softer headlights
// and spectators that keep their authored density. Opt in per stretch; nothing here changes existing materials.
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { MOVING_BASE, MOVING_SLOTS, STRIDE } from '../../../render/lighting/city/layout';
import type { Pipeline } from '../../../render/lighting/pipeline';
import { addLights, env, extendMaterial, type LocalLightDesc, type RenderSystem } from '../../../render/lighting/shared';
import { attachPbr } from '../../../render/materials/pbr/attach';
import { pbrGlsl } from '../../../render/materials/pbr/glsl';
import { loadPbr, pbrUniforms } from '../../../render/materials/pbr/store';
import { attachWear } from '../../../render/materials/wear/attach';
import type { CrowdSpot, CrowdsService } from '../../crowds/api';
import { STRIDE as VS, type Buf } from './dress/geo';

// ---------------------------------------------------------------- occlusion

export interface Occlusion {
  /** 0..1 share of the upper hemisphere open at a point, looking along n. */
  at(x: number, y: number, z: number, nx?: number, ny?: number, nz?: number): number;
  /** Multiply the occlusion into every vertex of these buffers. Call after the light bake. */
  apply(bufs: Buf[], strength?: number): void;
}

const DIRS: [number, number, number][] = [];
for (let i = 0; i < 16; i++) {
  const y = 1 - (i + 0.5) / 10, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
  DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}

/**
 * Voxelise the geometry of a stretch so recesses, soffits, wall feet and the ground beside barriers darken.
 * `solid(x, y, z)` may add occluders the stretch does not draw, such as neighbouring buildings.
 */
export function occlusionOf(bufs: Buf[], ground: (x: number, z: number) => number, o: { cell?: number; reach?: number; solid?: (x: number, y: number, z: number) => boolean } = {}): Occlusion {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const b of bufs) for (let i = 0; i < b.n * VS; i += VS) {
    const a = b.a;
    if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i];
    if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1];
    if (a[i + 2] < z0) z0 = a[i + 2]; if (a[i + 2] > z1) z1 = a[i + 2];
  }
  if (!Number.isFinite(x0)) return { at: () => 1, apply() {} };
  y1 = Math.min(y1, y0 + 40);
  let c = o.cell ?? 0.5;
  while (((x1 - x0) / c) * ((y1 - y0) / c) * ((z1 - z0) / c) > 24e6) c *= 1.25;
  const W = Math.ceil((x1 - x0) / c) + 1, H = Math.ceil((y1 - y0) / c) + 1, D = Math.ceil((z1 - z0) / c) + 1;
  const vox = new Uint8Array(W * H * D), floor = new Float32Array(W * D);
  for (let k = 0; k < D; k++) for (let i = 0; i < W; i++) floor[k * W + i] = ground(x0 + (i + 0.5) * c, z0 + (k + 0.5) * c);
  const idx = (x: number, y: number, z: number) => {
    const i = Math.floor((x - x0) / c), j = Math.floor((y - y0) / c), k = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || k < 0 || i >= W || j >= H || k >= D ? -1 : (j * D + k) * W + i;
  };
  const mark = (x: number, y: number, z: number, w: number) => { const q = idx(x, y, z); if (q >= 0) vox[q] = Math.min(255, vox[q] + w); };
  for (const b of bufs) {
    const a = b.a, I = b.idx;
    for (let t = 0; t < b.ni; t += 3) {
      const p = I[t] * VS, q = I[t + 1] * VS, r = I[t + 2] * VS;
      const id = a[p + 12];
      if (id === 44 || id === 45 || id === 52 || id === 54 || id === 62) continue;
      const ux = a[q] - a[p], uy = a[q + 1] - a[p + 1], uz = a[q + 2] - a[p + 2], vx = a[r] - a[p], vy = a[r + 1] - a[p + 1], vz = a[r + 2] - a[p + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (area < 1e-5) continue;
      const n = Math.min(80, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / (c * 0.7))));
      const cnt = (n * (n + 1)) / 2, w = Math.max(1, Math.min(255, Math.round(((area / cnt) / (c * c)) * 255)));
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
        const s = (i + 0.33) / n, u = (j + 0.33) / n;
        mark(a[p] + ux * s + vx * u, a[p + 1] + uy * s + vy * u, a[p + 2] + uz * s + vz * u, w);
      }
    }
  }
  const reach = o.reach ?? 7, solid = o.solid;
  const at = (x: number, y: number, z: number, nx = 0, ny = 1, nz = 0) => {
    const sx = x + nx * c * 1.1, sy = y + ny * c * 1.1, sz = z + nz * c * 1.1;
    let open = 0, tot = 0;
    for (const d of DIRS) {
      const w = d[0] * nx + d[1] * ny + d[2] * nz;
      if (w < 0.15) continue;
      tot += w;
      let T = 1;
      for (let s = 0.3, st = c * 0.8; s < reach && T > 0.08; s += st, st *= 1.18) {
        const px = sx + d[0] * s, py = sy + d[1] * s, pz = sz + d[2] * s;
        const i = Math.floor((px - x0) / c), k = Math.floor((pz - z0) / c);
        if (i < 0 || k < 0 || i >= W || k >= D) break;
        if (py < floor[k * W + i] - 0.1) { T *= 0.35; break; }
        const j = Math.floor((py - y0) / c);
        if (j >= H) break;
        if (j >= 0) { const v = vox[(j * D + k) * W + i]; if (v) T *= 1 - Math.min(0.9, (v / 255) * (1.1 - (0.6 * s) / reach)); }
        if (solid && s > 1.5 && solid(px, py, pz)) { T = 0.1; break; }
      }
      open += w * T;
    }
    return tot ? open / tot : 1;
  };
  return {
    at,
    apply(list, strength = 0.7) {
      const cache = new Map<number, number>();
      for (const b of list) {
        const a = b.a;
        for (let i = 0; i < b.n * VS; i += VS) {
          const id = a[i + 12];
          if (id === 44 || id === 45 || id === 46 || id === 54 || a[i + 15] > 0.5) continue;
          const nx = a[i + 3], ny = a[i + 4], nz = a[i + 5];
          const q = idx(a[i] + nx * 0.2, a[i + 1] + ny * 0.2, a[i + 2] + nz * 0.2);
          if (q < 0) continue;
          const f = Math.abs(ny) > 0.7 ? (ny > 0 ? 0 : 1) : Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
          const key = q * 6 + f;
          let v = cache.get(key);
          if (v === undefined) { v = at(a[i], a[i + 1], a[i + 2], nx, ny, nz); cache.set(key, v); }
          const k = 1 - strength * (1 - Math.min(1, v * 1.15));
          a[i + 11] *= k;
          // Lamps are baked without shadowing; let the same recesses hold less of their light.
          const l = 0.35 + 0.65 * k;
          a[i + 16] *= l; a[i + 17] *= l; a[i + 18] *= l;
        }
      }
    },
  };
}

// ---------------------------------------------------------------- surfaces

const swap = (src: string, from: string, to: string) => (src.includes(from) ? src.replace(from, () => to) : src);

export interface Finish {
  /** World height of the street, for grime at wall feet. */
  floor: number;
  /** 0..1.5, default 1. */
  wear?: number;
  /** Daylight fill and sun multipliers on these surfaces. Defaults 0.85 and 1.1. */
  fill?: number; sun?: number;
}

const FINISH = /* glsl */ `
if (id != 44 && id != 54 && id != 45 && id != 46 && id != 52 && id != 62) {
  float fk = fK.y;
  bool wall = abs(N.y) < 0.7;
  vec2 fm = wall ? vec2(dot(vDW.xz, normalize(vec2(N.z, -N.x) + 1e-5)), vDW.y) : vDW.xz;
  vec2 fdx = wall ? vec2(dot(px.xz, normalize(vec2(N.z, -N.x) + 1e-5)), px.y) : px.xz;
  vec2 fdy = wall ? vec2(dot(py.xz, normalize(vec2(N.z, -N.x) + 1e-5)), py.y) : py.xz;
  vec4 broad = textureGrad(dNoise, fm / 11.0, fdx / 11.0, fdy / 11.0);
  vec4 fine = textureGrad(dNoise, fm / 1.3, fdx / 1.3, fdy / 1.3);
  // Plain colour takes the relief of paint or concrete.
  if (id == 40 || id == 55 || id == 41) {
    int fs = id == 41 ? 12 : 0; vec4 m0 = dMat[fs * 3], m1 = dMat[fs * 3 + 1]; float fsc = 1.0 / m0.w;
    vec3 st = vec3(fm * fsc, m1.w);
    float dl = dLum(textureGrad(dAlb, st, fdx * fsc, fdy * fsc).rgb) / max(dLum(m0.rgb), 0.005);
    alb *= clamp(mix(1.0, dl, 0.6 * fk), 0.6, 1.5);
    bn += (textureGrad(dNrm, st, fdx * fsc, fdy * fsc).xy * 2.0 - 1.0) * 0.5;
    rough = max(rough, id == 41 ? 0.42 : 0.55);
  }
  if (scan >= 0 && wall) {
    // A second, coarser reading of the same scan keeps walls alive at chase distance.
    vec4 m0 = dMat[scan * 3], m1 = dMat[scan * 3 + 1]; float fsc = 0.23 / m0.w;
    float dl = dLum(textureGrad(dAlb, vec3(fm * fsc + 0.37, m1.w), fdx * fsc, fdy * fsc).rgb) / max(dLum(m0.rgb), 0.005);
    alb *= clamp(mix(1.0, dl, 0.45 * fk), 0.75, 1.3);
  }
  float outK = 1.0 - enc;
  if (wall) {
    float above = vDW.y - fK.x;
    vec4 run = textureGrad(dNoise, vec2(fm.x / 5.0, fm.y / 9.0), vec2(fdx.x / 5.0, fdx.y / 9.0), vec2(fdy.x / 5.0, fdy.y / 9.0));
    float streak = smoothstep(0.55, 0.9, run.g) * smoothstep(0.3, 0.7, broad.r);
    float foot = (1.0 - smoothstep(0.0, 0.35 + 0.7 * broad.b, above)) * step(-1.0, above);
    float g = clamp((streak * 0.16 + foot * 0.26) * fk, 0.0, 0.5) * outK;
    alb *= mix(vec3(1.0), vec3(0.62, 0.58, 0.52), g * 2.2);
    rough = min(1.0, rough + g * 0.4);
  } else if (N.y > 0.7) {
    float stain = smoothstep(0.6, 0.85, broad.b * 0.7 + fine.a * 0.3);
    alb *= 1.0 - 0.16 * stain * fk * outK;
  } else alb *= 0.92;
  alb *= 1.0 + ((broad.r - 0.5) * 0.16 + (fine.a - 0.5) * 0.08) * fk;
  rough = clamp(rough + (broad.a - 0.5) * 0.2 * fk, 0.1, 1.0);
  // Printed boards fade a little and never glow evenly.
  if (id == 43 || id == 57) { alb = mix(vec3(dLum(alb)), alb, 0.88) * (0.9 + 0.14 * broad.b); em *= 0.75 + 0.4 * broad.r; }
}
`;

/** Give a `dressMaterial` lived-in surfaces: relief on plain colour, grime at wall feet, rain streaks and uneven light. */
export function finishDress<T extends THREE.Material>(m: T, o: Finish): T {
  const k = { value: new THREE.Vector4(o.floor, o.wear ?? 1, o.fill ?? 0.85, o.sun ?? 1.1) };
  return extendMaterial(m, {
    id: 'stretch-finish', order: 20, uniforms: { fK: k },
    apply(s) {
      let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nuniform vec4 fK;');
      f = swap(f, 'if (em > 0.0) {', FINISH + 'if (em > 0.0) {');
      f = swap(f, 'reflectedLight.indirectDiffuse *= mix(0.45, 0.72, dayK);', 'reflectedLight.indirectDiffuse *= mix(0.45, fK.z, dayK);');
      f = swap(f, 'reflectedLight.directDiffuse *= mix(1.0, 1.18, dayK);', 'reflectedLight.directDiffuse *= mix(1.0, fK.w, dayK);');
      // Stretches that leave `dTune.w` at 0 get the same balance.
      f = swap(f, '#include <aomap_fragment>', 'if (dTune.w <= 0.0 && dEnc < 0.5) { reflectedLight.indirectDiffuse *= mix(1.0, fK.z, 1.0 - dEnv.x); reflectedLight.directDiffuse *= mix(1.0, fK.w, 1.0 - dEnv.x); }\n#include <aomap_fragment>');
      f = swap(f, 'srAO = dAO;', 'srAO = dAO; srSkyVis *= mix(0.55, 1.0, dAO);');
      s.fragmentShader = f;
    },
  });
}

// ---------------------------------------------------------------- ground

export interface Ground {
  /** GLSL run after the host's markings. In scope: uv, s, hw, edge, dx, dy, fx, fy, fwn, fw, wear, n1, n2, alb, rough, bn, hgt, yellow, white, rAO. */
  surface?: string;
  /** GLSL run after the light map is read into `L`. */
  light?: string;
  /** GLSL run after lighting. */
  after?: string;
  /** GLSL declarations for `surface`. */
  pars?: string;
  id?: string;
  /** Multiplier on kart headlights, default 0.3. */
  beam?: number;
  /** 0..1.5 age of the asphalt and paint. */
  age?: number;
  /** Daylight fill multiplier, default 0.9. */
  fill?: number;
  /** Daylight sun multiplier, default 1.15. */
  sun?: number;
}

/** Where a host replaced the shared markings, keep its layout and lay scanned grain and wear over it. */
const OVERLAY = /* glsl */ `
{
  float gReady = pbrReady();
  PbrSample gA = pbrSample(PBR_ASPHALT_CITY, uv, dx, dy);
  float gL = dLum(alb), gPaint = smoothstep(0.22, 0.4, gL);
  alb *= mix(vec3(1.0), clamp(gA.rel, 0.6, 1.6), 0.6 * gReady);
  rough = mix(rough, clamp(rough + gA.dRough, 0.6, 1.0), gReady);
  bn += gA.normal * 0.4 * gReady;
  vec3 gr;
  vec2 gd = pbrScatter(uv + 1.7, vec2(3.0, 9.0), vec2(1.8, 2.6), 0.3 * gK.y, 11.0, gr);
  pbrApplyDecal(pbrDecal(gr.y < 0.5 ? PBRD_CRACK : PBRD_OIL, gd, dx / 2.0, dy / 2.6), 0.45, alb, rough);
  alb = mix(alb, alb * 0.72, gPaint * smoothstep(0.45, 0.7, n2.a * 0.5 + gA.height * 0.5) * clamp(gK.y, 0.0, 1.0) * gReady);
}
`;

const ASPHALT = /* glsl */ `
{
  float ready = pbrReady();
  PbrSample A = pbrSample(PBR_ASPHALT_CITY, uv, dx, dy);
  PbrSample B2 = pbrSampleLod(PBR_ASPHALT_WORN, uv * 0.37 + 5.1, dx * 0.37, dy * 0.37, 1.0 - smoothstep(0.2, 0.6, fwn));
  float aged = smoothstep(0.45, 0.75, n1.b) * gK.y;
  vec3 rel = mix(A.rel, B2.rel, 0.35 + 0.3 * aged);
  alb = mix(alb, vec3(0.105, 0.104, 0.102) * clamp(rel, 0.45, 1.9) * (0.9 + 0.2 * n1.r) * (1.0 + 0.1 * aged), ready);
  rough = mix(rough, clamp(0.84 + A.dRough - 0.08 * wear, 0.6, 1.0), ready);
  bn = mix(bn, A.normal * 0.7, ready); hgt = mix(hgt, A.height, ready);
  vec3 rr;
  vec2 du = pbrScatter(uv, vec2(4.0, 13.0), vec2(2.2, 3.4), 0.3 * gK.y, 3.0, rr);
  pbrApplyDecal(pbrDecal(PBRD_REPAIR_PATCH, du, dx / 2.5, dy / 3.5), 0.55, alb, rough);
  du = pbrScatter(uv + 1.7, vec2(3.0, 9.0), vec2(1.8, 2.6), 0.3 * gK.y, 11.0, rr);
  pbrApplyDecal(pbrDecal(rr.y < 0.5 ? PBRD_CRACK : PBRD_OIL, du, dx / 2.0, dy / 2.6), 0.5, alb, rough);
  // Dust gathers along the gutter.
  alb = mix(alb, alb * vec3(1.25, 1.18, 1.08), (1.0 - smoothstep(0.0, 0.5 + 0.6 * n2.r, edge)) * 0.6 * gK.y);
}
`;

/** Scanned asphalt, soft repairs, worn paint and a gentler headlight beam for a `roadMaterial`. */
export function finishRoad<T extends THREE.Material>(m: T, o: Ground = {}): T {
  void loadPbr();
  // Custom GLSL needs its own program even when the caller gives no id.
  let h = 5381; for (const ch of (o.pars ?? '') + (o.surface ?? '') + (o.light ?? '') + (o.after ?? '')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  const k = { value: new THREE.Vector4(o.beam ?? 0.3, o.age ?? 1, o.fill ?? 0.9, o.sun ?? 1.15) };
  return extendMaterial(m, {
    id: `stretch-ground-${o.id ?? 'base'}-${h.toString(36)}`, order: 20, uniforms: { ...pbrUniforms, gK: k },
    apply(s) {
      let f = swap(s.fragmentShader, 'uniform float dEnd;', 'uniform float dEnd;\nuniform vec4 gK;\n' + pbrGlsl + '\n' + (o.pars ?? '') + '\n');
      f = swap(f, 'float patchM = step(0.72, ph)', 'float patchM = (1.0 - pbrReady()) * step(0.72, ph)');
      const own = f.includes('float yellow = 0.0, white = 0.0;');
      f = own ? swap(f, 'float yellow = 0.0, white = 0.0;', ASPHALT + 'float yellow = 0.0, white = 0.0;') : swap(f, 'vec2 off = lft * bn.x', OVERLAY + 'vec2 off = lft * bn.x');
      if (o.surface) { const at = f.includes('// Cast-iron covers.') ? '// Cast-iron covers.' : 'vec2 off = lft * bn.x'; f = swap(f, at, o.surface + '\n' + at); }
      if (o.light) f = swap(f, 'float fadeEnd =', o.light + '\nfloat fadeEnd =');
      if (o.after) f = swap(f, '#include <aomap_fragment>', o.after + '\n#include <aomap_fragment>');
      f = swap(f, 'float keep = 0.7 + 0.3 * smoothstep(0.25, 0.6, n2.a * 0.6 + hgt * 0.4);', 'float keep = mix(0.92, 0.5 + 0.45 * smoothstep(0.3, 0.62, n2.a * 0.5 + hgt * 0.5 + 0.12 - wear * 0.12), clamp(gK.y, 0.0, 1.0));');
      f = swap(f, 'vec3(0.5, 0.36, 0.1), yellow', 'vec3(0.46, 0.33, 0.1) * (0.8 + 0.4 * hgt), yellow');
      f = swap(f, 'vec3(0.6), white', 'vec3(0.52) * (0.8 + 0.4 * hgt), white');
      f = swap(f, 'vec2 off = lft * bn.x + fwd * bn.y;', 'pbrCalm(0.8, 0.62, fwn, on, rough, bn);\nvec2 off = lft * bn.x + fwd * bn.y;');
      f = swap(f, 'reflectedLight.indirectDiffuse *= mix(0.5, 0.75, 1.0 - dEnv.x);', 'reflectedLight.indirectDiffuse *= mix(0.5, gK.z, 1.0 - dEnv.x);');
      f = swap(f, 'reflectedLight.directDiffuse *= mix(1.0, 1.15, 1.0 - dEnv.x);', 'reflectedLight.directDiffuse *= mix(1.0, gK.w, 1.0 - dEnv.x);');
      s.fragmentShader = softenBeam(f, 'gK.x');
    },
  });
}

/** Scale kart headlights in a patched fragment shader. `gain` is a GLSL expression. */
export function softenBeam(src: string, gain: string) {
  let f = src.replace(/#define SR_BEAM_GAIN [^\n]*\n/, '');
  const only = `(id >= ${MOVING_BASE * STRIDE} && id < ${(MOVING_BASE + MOVING_SLOTS) * STRIDE} ? (${gain}) : 1.0)`;
  f = f.replace(/vec3 rad = B\.rgb \* att( \* [0-9.]+)?;/, () => `vec3 rad = B.rgb * att * ${only};`);
  return `#define SR_BEAM_GAIN (${gain})\n` + f;
}

// ---------------------------------------------------------------- spectators

export interface Spectators {
  /** Lights over the crowd after dark, as [x, y, z] points every 10–15 m. */
  lights?: [number, number, number][];
  color?: number; intensity?: number;
}

/**
 * Place spectators where they were authored, on every tier, and light them after dark.
 * The crowd simulation keeps the layout of groups authored for a race.
 * Returns the release.
 */
export function placeSpectators(crowds: CrowdsService, id: string, spots: readonly CrowdSpot[], o: Spectators = {}): () => void {
  const off: (() => void)[] = [];
  if (spots.length) {
    const h = crowds.place({ id, owner: 'lookdev', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots });
    if (h) off.push(() => h.release());
  }
  if (o.lights?.length) {
    const L: LocalLightDesc[] = o.lights.map(([x, y, z]) => ({ position: { x, y, z }, color: o.color ?? 0xffdcb8, preset: 'shop', intensity: o.intensity ?? 22, range: 14, ownerBaked: true }));
    off.push(addLights(L));
  }
  return () => { for (const f of off.splice(0).reverse()) f(); };
}

// ---------------------------------------------------------------- any material

export interface AnyFinish {
  /** 'ground' for roads and paving, 'built' for walls, kerbs and props. */
  kind: 'ground' | 'built';
  /** Scan from `src/render/materials/pbr`, or null to keep the host's own detail. */
  scan?: string | null;
  /** 0..1.5, default 1. */
  wear?: number;
  /** World height of the street, for grime at wall feet. */
  floor?: number;
  /** Daylight fill and sun multipliers. */
  fill?: number; sun?: number;
  /** Multiplier on kart headlights. Default 0.4 on ground, 1 elsewhere. */
  beam?: number;
}

/** The same treatment for a stretch's own MeshStandardMaterial: scanned grain, wear, light balance and softer headlights. */
export function finishAny<T extends THREE.MeshStandardMaterial>(m: T, o: AnyFinish): T {
  const ground = o.kind === 'ground', w = o.wear ?? 1, scan = o.scan === undefined ? (ground ? 'asphalt-city' : 'concrete') : o.scan;
  if (scan) attachPbr(m, { scan, strength: ground ? 0.8 : 0.6, wear: ground ? 0 : 0.5 * w });
  if (!ground) attachWear(m, { preset: 'auto', strength: w, floors: o.floor, indoor: 0 });
  const k = { value: new THREE.Vector4(o.fill ?? 0.9, o.sun ?? 1.1, o.beam ?? (ground ? 0.4 : 1), w) };
  const day = { value: 1 };
  const prev = m.onBeforeRender;
  m.onBeforeRender = function (...a) { day.value = 1 - THREE.MathUtils.smoothstep(env.night, 0.05, 0.5); prev.apply(this, a); };
  return extendMaterial(m, {
    id: `stretch-any-${ground ? 'g' : 'b'}`, order: 40, uniforms: { ...(ground ? pbrUniforms : {}), aK: k, aDay: day },
    apply(s) {
      let f = s.fragmentShader;
      if (!f.includes('#include <lights_physical_fragment>') || !f.includes('#include <aomap_fragment>')) return;
      f = swap(f, '#include <lights_pars_begin>', `#include <lights_pars_begin>\nuniform vec4 aK; uniform float aDay;\n${ground ? pbrGlsl : ''}`);
      if (ground) f = swap(f, '#include <lights_physical_fragment>', `{
  vec3 aW = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec2 aU = aW.xz, aX = dFdx(aU), aY = dFdy(aU); vec3 aR;
  float aReady = pbrReady();
  if (aReady > 0.0) {
    vec3 c = diffuseColor.rgb; float r = roughnessFactor;
    vec2 d = pbrScatter(aU, vec2(7.0, 9.0), vec2(2.2, 3.0), 0.3 * aK.w, 3.0, aR);
    pbrApplyDecal(pbrDecal(PBRD_REPAIR_PATCH, d, aX / 2.5, aY / 3.0), 0.45, c, r);
    d = pbrScatter(aU + 1.7, vec2(5.0, 6.0), vec2(1.8, 2.4), 0.3 * aK.w, 11.0, aR);
    pbrApplyDecal(pbrDecal(aR.y < 0.5 ? PBRD_CRACK : PBRD_OIL, d, aX / 2.0, aY / 2.4), 0.45, c, r);
    float paint = smoothstep(0.25, 0.42, dot(c, vec3(0.2126, 0.7152, 0.0722)));
    c *= 1.0 - 0.25 * paint * (1.0 - smoothstep(0.03, 0.1, max(length(aX), length(aY)))) * smoothstep(0.5, 0.75, pbrNoise(aU * 6.0)) * clamp(aK.w, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, c, aReady); roughnessFactor = mix(roughnessFactor, r, aReady);
  }
}
#include <lights_physical_fragment>`);
      f = swap(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(1.0, aK.x, aDay); reflectedLight.directDiffuse *= mix(1.0, aK.y, aDay);\n#include <aomap_fragment>');
      s.fragmentShader = softenBeam(f, 'aK.z');
    },
  });
}

// ---------------------------------------------------------------- local grade

export interface Grade {
  /** Stops added to exposure. */
  ev?: number;
  /** Multipliers, 1 = unchanged. */
  contrast?: number; saturation?: number;
  /** -1 cooler .. 1 warmer. */
  warmth?: number;
}
export type Grades = Partial<Record<'day' | 'late' | 'dusk' | 'night', Grade>>;

const NEUTRAL = { ev: 0, contrast: 1, saturation: 1, warmth: 0 };
type Full = typeof NEUTRAL;
interface Zone { g: Grades; line: [number, number][]; reach: number; fade: number }
type Post = { getOptions?(): { exposureBias: number; contrast: number; saturation: number; temperature: number }; setOptions?(o: Record<string, unknown>): void };

const zones: Zone[] = [];
let stopGrade: (() => void) | null = null;

/** Weight of each time band for a sun height. */
export function bands(y: number): Record<keyof Grades, number> {
  const ss = THREE.MathUtils.smoothstep, up = ss(y, 0, 0.1), high = ss(y, 0.2, 0.45), dark = ss(-y, 0.1, 0.2);
  return { day: up * high, late: up * (1 - high), dusk: (1 - up) * (1 - dark), night: (1 - up) * dark };
}

function distTo(line: [number, number][], x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], ex = line[i + 1][0] - ax, ez = line[i + 1][1] - az;
    const t = THREE.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

function startGrade(pipe: Pipeline) {
  const post = pipe.post as Post | null;
  if (!post?.getOptions || !post.setOptions) return () => {};
  const { exposureBias, contrast, saturation, temperature } = post.getOptions();
  const base = { exposureBias, contrast, saturation, temperature };
  let last = '';
  const q = (v: number) => Math.round(v * 40) / 40;
  const sys: RenderSystem = {
    name: 'lookdev-grade', init() {}, update() {},
    preRender(ctx) {
      const c = ctx.camera.position, b = bands(env.sunDir.y), acc: Full = { ev: 0, contrast: 0, saturation: 0, warmth: 0 };
      let total = 0;
      for (const zn of zones) {
        const k = (1 - THREE.MathUtils.smoothstep(distTo(zn.line, c.x, c.z), zn.reach, zn.reach + zn.fade)) * (1 - env.indoor) * (1 - duskLive.weight);
        if (k <= 0) continue;
        total += k;
        for (const band of Object.keys(b) as (keyof Grades)[]) {
          const g = zn.g[band]; if (!g) continue;
          for (const f of Object.keys(NEUTRAL) as (keyof Full)[]) acc[f] += ((g[f] ?? NEUTRAL[f]) - NEUTRAL[f]) * b[band] * k;
        }
      }
      const n = 1 / Math.max(1, total);
      const o = { exposureBias: q(base.exposureBias + acc.ev * n), contrast: q(base.contrast * (1 + acc.contrast * n)), saturation: q(base.saturation * (1 + acc.saturation * n)), temperature: q(base.temperature + acc.warmth * n) };
      const key = total > 0 ? Object.values(o).join() : '';
      if (key !== last) { last = key; post.setOptions!(key ? o : base); }
    },
  };
  pipe.systems.push(sys);
  return () => { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); if (last) post.setOptions!(base); };
}

/**
 * Correct exposure, contrast and colour while the camera is within `reach` metres of `line` (world x, z),
 * fading out over `fade` metres. Overlapping stretches share one correction. Returns the release.
 */
export function localGrade(ctx: WorldContext, line: [number, number][], g: Grades, reach = 40, fade = 60): () => void {
  const pipe = (ctx.services.get('render') as { pipeline?: Pipeline } | undefined)?.pipeline;
  if (!pipe) return () => {};
  const zn = { g, line, reach, fade };
  zones.push(zn); stopGrade ??= startGrade(pipe);
  return () => { const i = zones.indexOf(zn); if (i >= 0) zones.splice(i, 1); if (!zones.length) { stopGrade?.(); stopGrade = null; } };
}
