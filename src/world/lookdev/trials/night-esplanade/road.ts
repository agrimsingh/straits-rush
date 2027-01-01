// The Esplanade stretch's road after dark, with the asphalt, paint and light shape of the floodlit runs.
// The stretch keeps its own layout, granite forecourt, race cues and kart shadows; by day its own material returns.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { extendMaterial } from '../../../../render/lighting/shared';
import { SPAN } from '../../stretches/esplanade/plan';
import { ROAD_LIGHT } from '../fixtures/roadlight';
import { ROAD_PARS, roadUniform } from '../nightfix-road/surface';

export interface NightRoad { attached(): boolean; dispose(): void }

interface Look {
  /** Road irradiance as a multiple of the stretch's own mean. */
  gain: number;
  /** Share of the stretch's own softened pools left in. 0 is the shared even band. */
  pools: number;
  /** Strength of the shared falloff across and along the road. */
  shape: number;
  /** Slope from the truss side to the far side. */
  slope: number;
  /** Strength of wear and streaks, and of the fine grain. */
  wear: number; grain: number;
  /** Paint brightness. */
  paint: number;
  /** Light on the granite relative to the asphalt. */
  court: number;
  /** Share of the warm cast of the lamps kept. */
  warm: number;
  /** Specular sheen left. */
  sheen: number;
  /** Light on the ground beside the road. */
  outside: number;
  /** Light on barriers, kerbs and other upright dressing. */
  walls: number;
  /** Share of square repairs kept. */
  repairs: number;
  /** Extra light in the foreground, taken back from the distance. */
  level: number;
  /** Light added where the truss ends on the drive. */
  drive: number;
  /** Depth of chipping in the paint. */
  chips: number;
  /** Ageing: scanned aggregate, small repairs, kerb dust and faded, broken paint. 0 leaves the surface as it is. */
  aged: number;
}

const LOW: Look = { gain: 1.15, pools: 0.45, shape: 0.6, slope: 0.2, wear: 0.7, grain: 1.4, paint: 1.8, court: 0.55, warm: 0.8, sheen: 0.5, outside: 0.8, walls: 1.15, repairs: 0, level: 0.2, drive: 1.3, chips: 0.6, aged: 0 };
export const LOOKS: Record<string, Look> = {
  low: LOW,
  aged: { ...LOW, gain: 1.2, wear: 0.8, grain: 1.6, paint: 1.4, chips: 1, aged: 1.5 },
};
const DEFAULT = 'aged';

const F = (v: number) => v.toFixed(1);

const PARS = /* glsl */ `${ROAD_PARS}${ROAD_LIGHT}
uniform vec4 neA, neB, neC, neD;
uniform sampler2D neSoft;
// The shared asphalt with its wear and grain scaled.
vec3 neAsphalt(vec2 p, vec2 dx, vec2 dy, float line, float base) {
  vec3 a = nrAsphalt(p, dx, dy, line, base);
  float g = 1.0 + nrG * 0.1, tone = a.g / (NR_TINT.g * base * 1.02 * g);
  vec3 o = NR_TINT * base * 1.02 * (1.0 + nrG * 0.1 * neB.y) * mix(1.0, tone, neB.x);
  if (neC.z > 0.0) {
    // Scanned aggregate under the generated grain, and a faint unevenness along the road.
    float sc = clamp(eS(0.0, p / 1.7 + 0.3, dx / 1.7, dy / 1.7).x, -0.6, 0.9);
    float un = nrN(vec2(p.x / 2.6, p.y / 16.0)) + 0.5 * nrN(vec2(p.x / 1.3 + 7.0, p.y / 7.0)) - 0.75;
    o *= 1.0 + neC.z * (sc * 0.22 + un * 0.16);
  }
  return o;
}
// Occasional small repair inside a lane, with a darker sealed rim.
float neRepair(float lc, float id, float lw) {
  float s = nrP.y + id * 13.0, cell = floor(s / 26.0), h = nrH(vec2(cell, id + 31.0));
  if (h > 0.4) return 1.0;
  vec2 half_ = vec2(0.45 + fract(h * 57.0) * 0.6, 0.8 + fract(h * 23.0) * 2.2);
  vec2 c = vec2((fract(h * 91.0) - 0.5) * (lw - 2.0 * half_.x - 0.3), cell * 26.0 + 5.0 + fract(h * 13.0) * 16.0);
  vec2 q = abs(vec2(lc, s) - c) - half_;
  float sd = max(q.x, q.y) + nrChip * 0.012, aa = max(nrAA.x, nrAA.y * 0.5);
  float inn = clamp(0.5 - sd / (2.0 * aa), 0.0, 1.0), rim = nrBand(sd, 0.02, aa);
  float k = fract(h * 7.0) < 0.7 ? -0.13 : 0.1;
  return 1.0 + neC.z * (k * inn - 0.22 * rim);
}
float neLane(float lc, float id, float lw, float w) {
  float k = nrLane(lc, id, lw, w);
  // Undo the darkening of a repair where repairs are unwanted.
  k /= 1.0 - nrFresh * (0.16 + nrG * 0.04) * (1.0 - neD.x);
  k = mix(1.0, k, neB.x);
  if (neC.z > 0.0 && w > 0.0) k *= mix(1.0, neRepair(lc, id, lw), w);
  return k;
}
`;

type Sub = [string | RegExp, string];
const SUBS: Sub[] = [
  ['// Shadow a kart throws from a light in direction L', `${PARS}// Shadow a kart throws from a light in direction L`],
  ['vec3 alb; float rgh; vec2 bmp', 'vec3 neTar = neAsphalt(p, gx, gy, vEA.y, eTune.x);\n  vec3 alb; float rgh; vec2 bmp'],
  [/const float T0 = 1\.9;[\s\S]*?bmp = s0\.yz \* eTune\.z;/, 'alb = neTar; grit = nrGrain() * 2.0; rgh = 0.88;'],
  ['wheel = exp(-eSq((abs(lc) - 0.85) / 0.35)) * inside;',
    'wheel = exp(-eSq((abs(lc) - 0.85) / 0.35)) * inside;\n      { float y0 = nrP.y; nrP.y = ave.x; alb *= neLane(lc, floor(u / lw) + 9.0, lw, smoothstep(8.6, 8.0, abs(ave.y))); nrP.y = y0; }'],
  [`wheel = exp(-eSq((abs(lc) - 0.9) / 0.38)) * step(${F(SPAN.drive)}, s);`,
    `wheel = exp(-eSq((abs(lc) - 0.9) / 0.38)) * step(${F(SPAN.drive)}, s);\n      alb *= neLane(lc, floor(u / lw), lw, smoothstep(${F(SPAN.drive)}, ${F(SPAN.drive + 14)}, s) * smoothstep(0.0, 0.4, min(u, 5.0 * lw - u)));`],
  [/alb \*= mix\(1\.0, 0\.95 \+ 0\.1 \* eH[\s\S]*?alb \*= 1\.0 - 0\.06 \* oil;/, 'alb *= neLane(lc, lane, lw, smoothstep(0.0, 0.4, min(u, span - u)));'],
  [/wheel \*= 0\.65 \+ 0\.7 \* n3\.r;[\s\S]*?bw = lft \* bmp\.x \+ fwd \* bmp\.y;/,
    // Dust gathers along the kerb.
    'if (neC.z > 0.0) alb = mix(alb, vec3(1.25, 1.2, 1.12) * eTune.x * (1.0 + nrG * 0.12), neC.z * 0.5 * (1.0 - smoothstep(0.0, 1.3 + 0.8 * (n1.g - 0.5) + 0.15 * nrChip, edge)));'],
  // Calmer granite: the shared grain in place of the broad mottling.
  ['stone *= mix(1.0, 0.9 + 0.2 * h, fade) * (1.0 + g0.x * 0.5 + g1 * 0.35) * (0.9 + 0.2 * n1.g) * (0.94 + 0.12 * n2.r);',
    'stone *= mix(1.0, 0.93 + 0.14 * h, fade) * (1.0 + g0.x * 0.4 + nrG * 0.06 * neB.y);'],
  ['stone *= 1.0 - 0.06 * wear;', 'stone *= 1.0 - 0.04 * wear - 0.08 * neB.x * nrRub;'],
  ['stone *= mix(1.0, 0.93 + 0.14 * h, fade) * (1.0 + g0.x * 0.4 + nrG * 0.06 * neB.y);',
    'stone *= mix(1.0, 0.93 + 0.14 * h, fade) * (1.0 + g0.x * 0.4 + nrG * 0.06 * neB.y);\n    if (neC.z > 0.0) { vec2 jd0 = (0.5 - abs(f - 0.5)) * C; stone *= 1.0 + neC.z * (g1 * 0.15 + (h2 - 0.5) * 0.1 * fade + (n1.g - 0.5) * 0.12 - 0.08 * fade * (1.0 - smoothstep(0.0, 0.06, min(jd0.x, jd0.y)))); }'],
  ['float sr = 0.72 + (h2 - 0.5) * 0.12;', 'float sr = 0.8 + (h2 - 0.5) * 0.06;'],
  [/float chip = smoothstep\(-0\.1, 0\.35,[\s\S]*?alb = mix\(alb, pc \* \(1\.0 \+ grit \* 0\.15\), pk\);/,
    `float cover = mix(0.95, nrKeep(), neD.w);
    // On the paler granite the white keys keep their contrast.
    vec3 pc = (nrPaint(white * NR_WHITE * neB.z + (yellow * NR_YELLOW * vec3(1.1, 1.0, 0.6) + red * NR_RED) * mix(1.0, neB.z, 0.5)) * mix(1.0, eLook.w / eTune.x * 0.7, court) + black * vec3(0.018)) / tot;
    float pk = clamp(tot, 0.0, 1.0) * cover;
    if (neC.z > 0.0) {
      // Faded paint: duller, broken at the edges and scuffed where traffic crosses.
      float lum = dot(pc, vec3(0.2126, 0.7152, 0.0722));
      float age = nrN(vec2(p.x / 1.7 + 3.0, p.y / 5.0));
      float scuff = smoothstep(0.35, 0.85, age) * 0.5 + 0.4 * nrWheel + 0.35 * nrRub + 0.25 * court;
      vec3 dull = mix(vec3(lum), pc, 0.72) * (1.0 - 0.12 * age) * (1.0 + nrG * 0.1);
      float brk = mix(0.45 + 0.55 * smoothstep(-2.4, -0.9, nrChip - scuff * 1.6), 0.88 - 0.15 * scuff, nrFar);
      float rim = clamp(tot, 0.0, 1.0);
      rim = mix(rim * rim * (1.0 + 0.6 * clamp(nrChip, -1.0, 0.0)) , rim, step(0.999, rim));
      pc = mix(pc, dull, neC.z);
      pk = mix(pk, clamp(rim, 0.0, 1.0) * brk * (0.95 - 0.12 * scuff), neC.z);
    }
    alb = mix(alb, pc, pk);`],
  ['rgh = mix(rgh, 0.68, pk);', 'rgh = mix(rgh, 0.8, pk);'],
  ['eIrr = L * L * 4.0 * eLook.z * eEnv.x * mix(1.0, 0.5, court);',
    `{
    vec3 own = L * L * 4.0 * eLook.z;
    float want = neC.w;
    vec3 soft = textureLod(neSoft, vec2((s - ${F(SPAN.s0)}) / ${F(SPAN.s1 - SPAN.s0)}, d / 20.0 + 0.5), 0.0).rgb;
    soft = soft * soft * 4.0 * eLook.z;
    vec3 lit = mix(evenLight(soft, want), soft, neA.y);
    lit = mix(vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), lit, neC.x);
    float shape = mix(1.0, roadShape(vEW, edge, hw), neA.z) * (1.0 + neD.y * mix(1.0, -1.0, smoothstep(4.0, 40.0, distance(vEW, cameraPosition)))) * mix(1.0, neD.z, smoothstep(600.0, 640.0, s) * (1.0 - smoothstep(690.0, 740.0, s)));
    // The truss stands on the left up to the end of the esses.
    shape *= 1.0 + neA.w * clamp(d / hw, -1.0, 1.0) * (1.0 - smoothstep(655.0, 690.0, s));
    vec3 old = own * mix(1.0, 0.5, court);
    lit *= neA.x * shape * mix(1.0, neB.w, court);
    // Meet the stock road at the entry as the stretch did.
    eIrr = mix(old, lit, smoothstep(0.0, 10.0, s - ${F(SPAN.s0)})) * eEnv.x;
  }`],
  [/float day = 1\.0 - eEnv\.x;[\s\S]*?reflectedLight\.indirectSpecular \+= eIrr \* graze \* eGloss \* eTune\.w;/,
    'reflectedLight.directSpecular *= 0.6 * neC.y; reflectedLight.indirectDiffuse *= 0.8; reflectedLight.indirectSpecular *= 0.7 * neC.y;'],
];

export function patch(src: string): string | null {
  let s = src;
  for (const [a, b] of SUBS) {
    const next = s.replace(a, () => b);
    if (next === s) { console.warn('[night-esplanade] anchor missing:', String(a).slice(0, 60)); return null; }
    s = next;
  }
  return s;
}

/** Mean irradiance of the stretch's baked road light, and a softened copy without hard pool edges. */
function soften(t: THREE.DataTexture) {
  const { data, width: W, height: H } = t.image as { data: Uint8Array; width: number; height: number };
  let f = new Float32Array(W * H * 3), sum = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) f[i * 3 + c] = (data[i * 4 + c]! / 255) ** 2 * 4;
    const j = Math.floor(i / W);
    if (j >= H * 0.15 && j < H * 0.85) { sum += 0.2126 * f[i * 3]! + 0.7152 * f[i * 3 + 1]! + 0.0722 * f[i * 3 + 2]!; n++; }
  }
  // Two box passes, about 8 m along and 3 m across.
  const blur = (src: Float32Array, r: number, along: boolean) => {
    const o = new Float32Array(src.length);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const x = along ? Math.min(W - 1, Math.max(0, i + k)) : i, y = along ? j : Math.min(H - 1, Math.max(0, j + k));
        acc += src[(y * W + x) * 3 + c]!;
      }
      o[(j * W + i) * 3 + c] = acc / (2 * r + 1);
    }
    return o;
  };
  for (let p = 0; p < 2; p++) f = blur(blur(f, 8, true), 4, false);
  const out = new Uint8Array(W * H * 4).fill(255);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, Math.round(Math.sqrt(f[i * 3 + c]! / 4) * 255));
  const tex = new THREE.DataTexture(out, W, H); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { mean: sum / Math.max(1, n), tex };
}

/** The uniforms the stretch bound to its road. */
function uniformsOf(m: THREE.Material, r: THREE.WebGLRenderer) {
  const lib = THREE.ShaderLib.physical;
  const probe = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(probe, r);
  return probe;
}

export function attach(ctx: WorldContext, mesh: THREE.Mesh): NightRoad | null {
  const own = mesh.material as THREE.MeshStandardMaterial;
  // Compile through the stretch's own extensions only, ahead of the shared road texture.
  let host: Record<string, THREE.IUniform> = {}, src: string | null = null, key = '';
  extendMaterial(own, { id: 'night-esplanade-probe', order: 1e6, apply(s) { host = s.uniforms; src = s.fragmentShader; } });
  const probe = uniformsOf(own, ctx.renderer);
  key = own.customProgramCacheKey();
  const light = host.eLight?.value as THREE.DataTexture | undefined;
  if (!src || !light || !patch(src)) return null;
  const { mean, tex } = soften(light), want = mean * (host.eLook!.value as THREE.Vector4).z;

  const A = new THREE.Vector4(), B = new THREE.Vector4(), C = new THREE.Vector4(), D = new THREE.Vector4(), out = { value: new THREE.Vector2(1, 1) };
  const set = (l: Look) => { A.set(l.gain, l.pools, l.shape, l.slope); B.set(l.wear, l.grain, l.paint, l.court); C.set(l.warm, l.sheen, l.aged, want); D.set(l.repairs, l.level, l.drive, l.chips); out.value.set(l.outside, l.walls); };
  const base = LOOKS[ctx.params.raw.get('night-esplanade') ?? ''] ?? LOOKS[DEFAULT]!;
  set(base);

  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: own.polygonOffsetFactor, polygonOffsetUnits: own.polygonOffsetUnits });
  m.name = 'night-esplanade-road'; m.userData.pbr = 'own';
  const keep: Record<string, THREE.IUniform> = {};
  for (const [k, v] of Object.entries(host)) if (/^e[A-Z]/.test(k)) keep[k] = v;
  const frag = patch(src)!, vert = probe.vertexShader;
  extendMaterial(m, {
    id: `night-esplanade|${key}`, uniforms: { ...keep, ...roadUniform(), neA: { value: A }, neB: { value: B }, neC: { value: C }, neD: { value: D }, neSoft: { value: tex } },
    apply(s) { s.vertexShader = vert; s.fragmentShader = frag; },
  });

  // Ground beside the road takes less spill, so the lit track stands apart.
  const dress = new Set<THREE.Material>();
  for (const o of mesh.parent?.children ?? []) { const d = (o as THREE.Mesh).material as THREE.Material | undefined; if (d?.name === 'dress-uber') dress.add(d); }
  for (const d of dress) extendMaterial(d, {
    id: 'night-esplanade-spill', order: 100, uniforms: { neOut: out },
    apply(s) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 neOut;')
        .replace('srLocalIrradiance = dGlass > 0.5 ? vec3(0.0) : irr;', 'irr *= mix(1.0, mix(neOut.y, neOut.x, smoothstep(0.7, 0.95, normalize(vDN).y)), dEnv.x);\n  srLocalIrradiance = dGlass > 0.5 ? vec3(0.0) : irr;');
    },
  });

  mesh.material = m;
  const w = window as unknown as Record<string, unknown>;
  w.__nightEsplanade = { want, looks: LOOKS, tune: (l: Partial<Look> | string | null) => {
    mesh.material = l === null ? own : m;
    set(l === null ? { ...base, outside: 1, walls: 1 } : typeof l === 'string' ? LOOKS[l]! : { ...base, ...l });
  } };
  return {
    attached: () => !!mesh.parent?.parent,
    dispose() { mesh.material = own; out.value.set(1, 1); m.dispose(); tex.dispose(); delete w.__nightEsplanade; },
  };
}
