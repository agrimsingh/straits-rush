// Takes the polish off the core's road and trees: worn asphalt, faded paint, muted and varied crowns
// with gaps, and weathered bark. Applied to the built run, so the core stays as it is.
import * as THREE from 'three';
import { env } from '../../../../render/lighting/shared';
import { roadGlsl, roadUniforms, shadeGlsl, UNIFORMS } from '../../../trackside/roadtex/glsl';
import { loadRoadTex, resolveLook } from '../../../trackside/roadtex';
import { patchRoadTex, type Host } from '../../../trackside/roadtex/patches';
import { Rng, type V } from '../../stretch/dress/geo';
import type { RunContext } from '../baked-core';
import { shadeKarts } from '../baked-core/karts';

/** Per-tree leaf colour: olive, grey-green, deep green and a yellower flush. */
const GREENS: V[] = [[1.15, 0.98, 0.85], [0.95, 0.95, 1.1], [0.82, 0.88, 0.9], [1.25, 1.08, 0.85], [1.0, 0.96, 1.0]];
export const greenOf = (r: Rng): V => { const g = r.pick(GREENS), k = r.r(0.9, 1.1); return [g[0] * k, g[1] * k, g[2] * k]; };

const COMMON = /* glsl */ `
  float bIn = bOn * step(0.0, bU) * step(bU, bN);
  float bId = bI + (bOpp ? 4.0 : 0.0);
  float bDust = (1.0 - smoothstep(0.2, 1.8, edge + (n2.g - 0.5) * 1.2 + (n1.r - 0.5))) * (0.5 + 0.5 * n1.a);
  alb = mix(alb, vec3(0.125, 0.113, 0.098) * grain, bDust * 0.55);
  float bSeam = rL((bU - bB) * bW - 0.35 - 0.1 * sin(s * 0.4), 0.025, fx) * bIn * smoothstep(0.45, 0.6, n1.g);
  alb *= 1.0 - 0.3 * bSeam;
`;

/** Lane wear from the shared road texture, with dust along the kerbs and a few sealed seams. Runs inside the lane block. */
export const TAR = COMMON + '/*btar*/';
/** Fallback paint wear, also used when the shared texture is missing. */
export const PAINT = 'float bWear = 0.5 + 0.28 * smoothstep(0.3, 0.7, n2.b); W *= bWear; Y *= bWear;';

const KEEP = 'float keep = (0.62 + 0.33 * smoothstep(0.25, 0.65, n2.a * 0.6 + n1.b * 0.4)) * (1.0 - iron) * (1.0 - 0.3 * tyre);';
const WHITE = 'alb = mix(alb, vec3(0.5, 0.5, 0.49), W * keep);', YELLOW = 'alb = mix(alb, vec3(0.55, 0.36, 0.08), Y * keep);';
const GRAIN = 'float grain = clamp(1.0 + (dot(g.rel, vec3(0.333)) - 1.0) * rTune2.x, 0.5, 1.6);';
const TYRE = 'alb *= 1.0 - 0.14 * tyre * (0.5 + streak) - 0.1 * mid * n1.g;';

const TEX: Host = {
  names: ['baked-road'], head: 'uniform sampler2D rNoise;', tar: 0.86, grain: 1.1, far: 0.4, lanes: 1.4, tone: 1.3, ink: 0.9, sat: 0.85,
  subs: [
    [GRAIN, 'rtBegin(vec2(d, s + 1584.0), dx, dy, rtN); float grain = 1.0 + rtGrit();'],
    ['alb = vec3(rTune.x) * vec3(0.98, 1.0, 1.02) * grain * (0.88 + 0.24 * n1.r) * (0.94 + 0.12 * streak);', 'alb = vec3(rTune.x) * rtTarOf(vec3(rTune.x)) * (0.95 + 0.1 * n1.r);'],
    ['rough = 0.88 + g.dRough * 0.5; bn = g.normal * 0.35;', 'rough = 0.9 + rtRough(); bn = rtBump();'],
    [TYRE, ''],
    ['/*btar*/', 'alb *= rtLanes(bC, bW, bId, max(bIn, 0.35)); rtAge = 0.2 + 0.1 * step(bA + 0.2, bX) * step(bX, bA + 1.2);'],
    [PAINT, ''],
    [KEEP, 'rtIron = iron; float keep = rtCover(max(rtWheel, 0.4 * n1.b));'],
    [WHITE, 'alb = mix(alb, rtInk(vec3(0.5, 0.5, 0.49)), W * keep);'],
    [YELLOW, 'alb = mix(alb, rtInk(vec3(0.55, 0.36, 0.08)), Y * keep);'],
    ['rough = mix(rough, 0.65, paint);', 'rough = mix(rough, 0.78, paint);'],
  ],
};
const SHADE = /* glsl */ `if (rtPainted > 0.0 && rtN < 1.0) {
  float bInk = clamp((rtLum(diffuseColor.rgb) / rtBase - 1.3) * 1.2, 0.0, 1.0) * (1.0 - rtN);
  reflectedLight.indirectDiffuse *= 1.0 - 0.4 * bInk;
  reflectedLight.indirectSpecular *= 1.0 - 0.6 * bInk;
}
`;

async function road(c: RunContext, m: THREE.Material) {
  const tex = await loadRoadTex(c.hi ? 16 : 8).catch(() => null);
  if (!tex) return;
  const look = resolveLook(TEX), u = { value: new Float32Array(UNIFORMS * 4) };
  let night = -1;
  const sync = () => { if (Math.abs(env.night - night) > 0.01) { night = env.night; roadUniforms(u.value, look, night); } };
  sync();
  c.onUpdate(sync); c.onDispose(() => tex.dispose());
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    Object.assign(s.uniforms, { rtTex: { value: tex }, rtU: u });
    // Paint in shade gives up fill light, so markings darken with the road.
    s.fragmentShader = patchRoadTex(s.fragmentShader, TEX, (e, p) => roadGlsl(look, e, p, c.hi)).src.replace(shadeGlsl, () => SHADE);
  };
  m.customProgramCacheKey = () => `${key()}|bayfront`;
  m.needsUpdate = true;
}

const swap = (src: string, a: string, b: string) => src.replace(a, () => b);

/** Smooth value noise in 0..1 over the world. */
const hash = (x: number, y: number, z: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k);
  const l = (p: number, q: number, t: number) => p + (q - p) * t;
  const at = (dz: number) => l(l(hash(i, j, k + dz), hash(i + 1, j, k + dz), a), l(hash(i, j + 1, k + dz), hash(i + 1, j + 1, k + dz), a), b);
  return l(at(0), at(1), c);
}

/** Opens gaps in the crowns, varies their colour and darkens the foot of each trunk. */
function shape(m: THREE.Mesh) {
  const buf = (m.geometry.attributes.position as THREE.InterleavedBufferAttribute).data, A = buf.array as Float32Array, n = buf.stride, o = m.parent!.position;
  if (m.name === 'foliage-bark') {
    for (let i = 0; i < A.length; i += n) {
      const x = A[i]! + o.x, y = A[i + 1]! + o.y - 4, z = A[i + 2]! + o.z;
      const k = (0.55 + 0.45 * Math.min(1, Math.max(0, y / 1.8))) * (0.7 + 0.6 * noise(x * 0.7, y * 0.5, z * 0.7));
      A[i + 15] = k; A[i + 16] = k * 0.98; A[i + 17] = k * 0.95;
    }
    return;
  }
  const gap = 0.33;
  for (let i = 0; i + 4 * n <= A.length; i += 4 * n) {
    if (A[i + 13]! > 1.5) continue;
    const cx = (A[i]! + A[i + 2 * n]!) / 2, cy = (A[i + 1]! + A[i + 2 * n + 1]!) / 2, cz = (A[i + 2]! + A[i + 2 * n + 2]!) / 2;
    const x = cx + o.x, y = cy + o.y, z = cz + o.z;
    const hole = noise(x / 3.2, y / 2.6, z / 3.2), hue = noise(x / 4 + 40, y / 4, z / 4) - 0.5;
    const k = hole < gap ? 0.15 : 0.8 + 0.35 * Math.min(1, (hole - gap) * 4);
    for (let v = i; v < i + 4 * n; v += n) {
      A[v] = cx + (A[v]! - cx) * k; A[v + 1] = cy + (A[v + 1]! - cy) * k; A[v + 2] = cz + (A[v + 2]! - cz) * k;
      A[v + 15] = A[v + 15]! * (1 + hue * 0.7); A[v + 16] = A[v + 16]! * (1 + hue * 0.3); A[v + 17] = A[v + 17]! * (1 - hue * 0.3);
      // Deeper shade where little sun gets in.
      A[v + 12] = A[v + 12]! * (0.8 + 0.4 * A[v + 11]!);
    }
  }
}

function shade(m: THREE.ShaderMaterial) {
  let f = m.fragmentShader;
  if (m.name === 'foliage-bark') {
    f = swap(f, 'vec3 alb = texture2D(tA, vUv).rgb * fK2.w;', 'vec3 alb = texture2D(tA, vUv).rgb * fK2.w * vC; alb = mix(vec3(dot(alb, vec3(0.333))), alb, 0.7);');
  } else if (m.name === 'foliage-leaf') {
    f = swap(f, 'const vec3 TINT = vec3(1.6, 1.7, 0.6);', 'const vec3 TINT = vec3(1.45, 1.5, 0.95);');
    f = swap(f, 'return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.05) * uLeaf.x;', `return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, l.z > 1.5 ? 1.0 : 0.62) * uLeaf.x * (l.z > 1.5 ? 1.0 : 1.15);`);
  }
  m.fragmentShader = f; m.needsUpdate = true;
}

export async function weather(c: RunContext, root: THREE.Group) {
  const seen = new Set<THREE.Material>(), jobs: Promise<void>[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.name === 'foliage-leaves' || m.name === 'foliage-bark') shape(m);
    const mat = m.material as THREE.ShaderMaterial;
    if (seen.has(mat)) return;
    seen.add(mat);
    if (mat.name === 'baked-road') jobs.push(road(c, mat));
    else if (mat.name.startsWith('foliage-')) shade(mat);
  });
  if (c.ctx.quality.shadows) {
    const ss = THREE.MathUtils.smoothstep, mid = c.route.p(1690, 0);
    const z = shadeKarts(c.ctx, c.race, 0.5, (x, y, zz) => {
      if (Math.hypot(x - mid[0], zz - mid[2]) > 160) return 0;
      const l = c.route.loc(x, zz, 1690);
      return l.outside > 6 || Math.abs(y - l.y) > 4 ? 0 : ss(l.s, c.s0 - 15, c.s0 + 10) * (1 - ss(l.s, c.s1 - 10, c.s1 + 15));
    });
    c.onUpdate(z.tick); c.onDispose(z.release);
  }
  await Promise.all(jobs);
}
