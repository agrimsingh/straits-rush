import * as THREE from 'three';
import { adaptedEv } from '../../../render/lighting/shared/hooks';
import { bayClusterDay, bayClusterDayU } from '../marina-bay-financial-centre/bay-cluster-rebuild-day';
import { BAKE_LIT, BAKE_OFF_PARS, BAKE_OFF_PRE, BAKE_PARS, BAKE_POST, BAKE_PRE, BAKE_VERT, BAKE_VERT_PARS } from './bake/glsl';
import { SCAN_IDS, SCANS } from './bake/scans';
import type { ScanFields } from './bake/spec';
import { BAY_PRE, bayLit, bayU, sharedBayLit } from './baybaked';
import { fullertonFit, fullertonFitU, fullertonPart } from '../fullerton/fullerton-fit';
import { offerSides, patchSides, sharesSides } from './sides';
import { mergeSources, uniformsFit, type Merged, type ShareSource } from './share/merge';
import { attachKitWear, finishRow, REAL_LIT, REAL_PARS, REAL_SURFACE, realismUniforms, type FinishFields } from './finish';

export type Pattern =
  | 'plain' | 'concrete' | 'stone' | 'panels' | 'tiles' | 'windows' | 'curtain'
  | 'fins' | 'louvres' | 'foliage' | 'roof' | 'planks' | 'water' | 'trigrid' | 'brushed';
const PATTERNS: Pattern[] = ['plain', 'concrete', 'stone', 'panels', 'tiles', 'windows', 'curtain', 'fins', 'louvres', 'foliage', 'roof', 'planks', 'water', 'trigrid', 'brushed'];

export type GlowMode = 'emit' | 'windows' | 'flood' | 'show' | 'chase';
const GLOWS: GlowMode[] = ['emit', 'windows', 'flood', 'show', 'chase'];

export interface Glow {
  /**
   * emit: uniform emission. windows: randomly lit facade cells. flood: uplight that tints the albedo
   * and fades with height above `base`. show: animated multi-hue cycling driven by per-vertex `phase`.
   * chase: pulses travelling along `phase`.
   */
  mode?: GlowMode;
  color?: number;
  /** Relative intensity. 1 ≈ a lit office window; 2–4 for LED accents. */
  intensity?: number;
  /** windows: fraction of lit cells 0..1. */
  lit?: number;
  /** windows: how many neighbouring cells tend to switch together (1 = independent). */
  cluster?: number;
  /** flood: v (metres) where the light sits, and the height over which it fades. */
  base?: number;
  reach?: number;
  /** flood: residual level far from the light (0..1, default 0.25) and whether to spare upward faces. */
  floor?: number;
  wallsOnly?: boolean;
  /** 0..1 share of the glow also visible by day (interiors, signs). */
  day?: number;
  /** show/chase speed multiplier. */
  speed?: number;
  /** Secondary colour for windows variety / chase. */
  color2?: number;
}

export interface SurfaceSpec extends ScanFields, FinishFields {
  /** sRGB hex of the dominant colour: wall, or glass for pattern 'curtain'. */
  color?: number;
  roughness?: number;
  metalness?: number;
  pattern?: Pattern;
  /** Pattern cell size in metres [width along u, height along v]. */
  cell?: readonly [number, number];
  /** Secondary colour: glass for 'windows', frame/spandrel for 'curtain', accent elsewhere. */
  color2?: number;
  /** windows/curtain: fraction of the cell that is glass [x, y]. fins/louvres: fill[0] is the fin coverage. */
  fill?: readonly [number, number];
  /** Vertical offset of the window inside its cell, -0.5..0.5. */
  shift?: number;
  /** Recess/relief strength 0..2. */
  relief?: number;
  /** Per-cell and large-scale colour variation 0..1. */
  variation?: number;
  /** Dirt and rain streaking 0..1. */
  grime?: number;
  /** windows/curtain: number of panes across one lit room. */
  panes?: number;
  /** 0..1 enclosure for interior surfaces; pair with `ambient` light. */
  indoor?: number;
  /** Interior ambient light [r, g, b] in irradiance units (about 0.5–2), or a hex colour. */
  ambient?: number;
  ambientIntensity?: number;
  /** windows/curtain: calmer coated architectural glass with coherent reflections and broader rooms. Recommended for new work. */
  coated?: boolean;
  /** Glass reflection strength 0..1 for glazed patterns. */
  reflect?: number;
  glow?: Glow;
  /** < 1 puts the surface in the transparent pass (costs one extra draw call in total). */
  opacity?: number;
  doubleSided?: boolean;
  /** Response to rain 0..1. Use 0 for sheltered interiors. Default 1. */
  wet?: number;
  seed?: number;
  /** Up to eight free numbers for extendUber code, read as vec4 lmU0 and lmU1. */
  params?: readonly number[];
  /** Extended shared material from extendUber(); keeps all kit features. */
  uber?: THREE.Material;
  /** Escape hatch: render with your own material (one extra draw call) using attributes uv and color. */
  material?: THREE.Material;
}

export interface Surface {
  readonly index: number;
  readonly key: string;
  readonly rgb: readonly [number, number, number];
  readonly cell: readonly [number, number];
  readonly spec: SurfaceSpec;
  readonly material?: THREE.Material;
  readonly uber?: THREE.Material;
}

const TEXELS = 15;
// Building every landmark takes about 4,100 rows.
const ROWS = 8192;
const table = new Float32Array(TEXELS * 4 * ROWS);
const tableTex = new THREE.DataTexture(table, TEXELS, ROWS, THREE.RGBAFormat, THREE.FloatType);
tableTex.magFilter = tableTex.minFilter = THREE.NearestFilter;
tableTex.generateMipmaps = false;
tableTex.needsUpdate = true;
const registry = new Map<string, Surface>();
const byIndex: Surface[] = [];
/** Surface stored in a table row. */
export const surfaceAt = (i: number): Surface => byIndex[i];
const inputs: SurfaceSpec[] = [];
/** The spec a table row was created from. */
export const surfaceInput = (i: number): SurfaceSpec => inputs[i];
const tmp = new THREE.Color();
const lin = (hex: number): [number, number, number] => { tmp.setHex(hex); return [tmp.r, tmp.g, tmp.b]; };

const DEFAULTS: Partial<Record<Pattern, Partial<SurfaceSpec>>> = {
  plain: { cell: [4, 4], variation: 0.15, relief: 0.3 },
  concrete: { cell: [3, 3], variation: 0.35, relief: 0.5, grime: 0.3, roughness: 0.85 },
  stone: { cell: [1.2, 0.6], variation: 0.4, relief: 0.8, grime: 0.2, roughness: 0.8 },
  panels: { cell: [1.5, 3], variation: 0.3, relief: 0.5, roughness: 0.45 },
  tiles: { cell: [0.6, 0.6], variation: 0.3, relief: 0.5 },
  windows: { cell: [3.2, 3.6], fill: [0.55, 0.55], color2: 0x2a343c, reflect: 0.5, relief: 1, variation: 0.25 },
  curtain: { cell: [1.6, 4], fill: [0.94, 0.8], color2: 0x8a9096, reflect: 0.75, relief: 0.6, variation: 0.35, roughness: 0.4 },
  fins: { cell: [0.8, 4], fill: [0.4, 1], relief: 1, variation: 0.15 },
  louvres: { cell: [6, 0.5], fill: [0.5, 1], relief: 1, variation: 0.15 },
  foliage: { cell: [0.5, 0.5], variation: 0.6, relief: 1.2, roughness: 0.8 },
  roof: { cell: [0.35, 0.3], variation: 0.4, relief: 1, grime: 0.3, roughness: 0.75 },
  planks: { cell: [3, 0.18], variation: 0.4, relief: 0.6, roughness: 0.7 },
  water: { cell: [2, 2], roughness: 0.06, relief: 0.4, reflect: 0.4 },
  trigrid: { cell: [3, 3], fill: [0.9, 0.9], color2: 0xb8bcc0, reflect: 0.7, relief: 0.5, variation: 0.3 },
  brushed: { cell: [2, 2], roughness: 0.35, metalness: 1, variation: 0.2, relief: 0.2 },
};

const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/** Create (or reuse) a surface. Cheap to call repeatedly with the same spec. */
export function surface(input: SurfaceSpec): Surface {
  if (input.material) {
    return { index: 0, key: 'm:' + input.material.uuid, rgb: lin(input.color ?? 0xffffff), cell: input.cell ?? [1, 1], spec: input, material: input.material };
  }
  const id = JSON.stringify({ ...input, uber: input.uber?.uuid });
  const hit = registry.get(id);
  if (hit) return hit;
  const pattern = input.pattern ?? 'plain';
  const s: SurfaceSpec = { ...DEFAULTS[pattern], ...input };
  const index = registry.size;
  if (index >= ROWS) throw new Error('landmark surface table full');
  const col = s.color ?? 0xa0a0a0;
  const cell = s.cell ?? [2, 2];
  const fill = s.fill ?? [0.5, 0.5];
  const c2 = lin(s.color2 ?? mixHex(col, 0x000000, 0.45));
  const g = s.glow;
  const glazed = pattern === 'windows' || pattern === 'curtain' || pattern === 'trigrid';
  const mode = g ? GLOWS.indexOf(g.mode ?? (glazed ? 'windows' : 'emit')) : -1;
  const gi = g?.intensity ?? 1;
  const gc = lin(g?.color ?? 0xffd9a8).map((v) => v * gi);
  const gc2 = lin(g?.color2 ?? (mode === 1 ? 0xcfe0ff : g?.color ?? 0xff60c0)).map((v) => v * gi);
  const o = index * TEXELS * 4;
  const amb = lin(s.ambient ?? 0xfff0dc).map((v) => v * (s.ambientIntensity ?? (s.indoor ? 1 : 0)));
  const transparent = (s.opacity ?? 1) < 1;
  table.set([
    s.roughness ?? 0.7, s.metalness ?? 0, PATTERNS.indexOf(pattern), s.variation ?? 0.2,
    cell[0], cell[1], fill[0], fill[1],
    c2[0], c2[1], c2[2], s.reflect ?? 0.5,
    gc[0], gc[1], gc[2], mode,
    g?.lit ?? 0.4, (s.seed ?? index * 7.31) % 97, s.grime ?? 0.1, s.relief ?? 0.4,
    s.shift ?? 0, g?.base ?? 0, g?.reach ?? 25, g?.day ?? 0,
    gc2[0], gc2[1], gc2[2], s.opacity ?? 1,
    g?.speed ?? 1, s.wet ?? 1, g?.cluster ?? 3, Math.max(1, Math.round(s.panes ?? 1)),
    g?.floor ?? 0.25, g?.wallsOnly ? 1 : 0, s.indoor ?? 0, s.coated ? 1 : 0,
    amb[0], amb[1], amb[2], (s.bounce ?? 1) * ((input.uber && recipes.get(input.uber)?.[2]?.bounce) ?? 1),
  ], o);
  if (s.params) table.set(s.params.slice(0, 8), o + 40);
  const scan = s.scan && SCANS[s.scan], bk = s.bake || {};
  table.set([scan ? SCAN_IDS.indexOf(s.scan!) + 1 : 0, scan ? 1 / (s.scanScale ?? scan.size) : 1, s.scanStrength ?? 1, scan ? (s.scanMacro ?? 1) * scan.macro : 0,
    bk.light ?? 1, bk.keep ?? (mode === 2 ? 0.25 : 1), bk.ao ?? 1, bk.nightSky ?? 1], o + 48);
  table.set(finishRow(s, !input.uber && (mode === 0 || mode === 3 || mode === 4)), o + 56);
  tableTex.needsUpdate = true;
  const surf: Surface = {
    index, spec: s, rgb: lin(col), cell, uber: input.uber,
    key: input.uber ? 'u:' + input.uber.uuid : transparent ? 'glass' : s.doubleSided ? 'double' : 'opaque',
  };
  registry.set(id, surf); byIndex[index] = surf; inputs[index] = input;
  return surf;
}

/** Environment uniforms shared by every landmark material. */
export const landmarkUniforms = {
  uLmTable: { value: tableTex },
  uLmNight: { value: 0 },
  uLmWet: { value: 0 },
  /** 1 when the shared weather system applies wetness. */
  uLmSharedWet: { value: 0 },
  uLmTime: { value: 0 },
  /** Global multiplier on emission, to match the engine's exposure at night. */
  uLmGlow: { value: 1.0 },
  /** Night restraint in game: x gain on emission and baked light, y soft limit on emission (0 = off). */
  uLmCalm: { value: new THREE.Vector2(1, 0) },
  /** 0 disables fine detail (low quality). */
  uLmDetail: { value: 1 },
  /** Multiplier on window occupancy. */
  uLmOccupancy: { value: 1 },
  /** External show colour (rgb) and blend weight (a), driven by the engine adapter. */
  uLmShow: { value: new THREE.Vector4(1, 1, 1, 0) },
  ...realismUniforms,
};

/** Restraint on night emission and baked light: [gain, soft limit]. `lmcalm=0` disables, `lmcalm=0.8,1.5` overrides. */
export const NIGHT_CALM: readonly [number, number] = [0.75, 1];
export function calmFrom(q: string | null): readonly [number, number] {
  if (q === null) return NIGHT_CALM;
  if (q === '0') return [1, 0];
  const [g, l] = q.split(',').map(Number);
  return [g > 0 ? g : NIGHT_CALM[0], l > 0 ? l : NIGHT_CALM[1]];
}
/** Needs uLmNight and uLmCalm in scope. */
export const CALM_GLSL = '// Gain for night light that bypasses totalEmissiveRadiance.\nfloat lmCalmGain() { return mix(1.0, uLmCalm.x, uLmNight); }\n';
/**
 * The same restraint for wholly custom materials (ShaderMaterial, patched Lambert).
 * Put `CALM_HELPER.glsl` in the fragment shader, merge `CALM_HELPER.uniforms` and multiply night light by `lmCalmGain()`.
 * A shader that already declares `uLmNight` uses `CALM_HELPER.declared` instead.
 */
export const CALM_HELPER = {
  glsl: 'uniform float uLmNight;\nuniform vec2 uLmCalm;\n' + CALM_GLSL,
  declared: 'uniform vec2 uLmCalm;\n' + CALM_GLSL,
  uniforms: { uLmNight: landmarkUniforms.uLmNight, uLmCalm: landmarkUniforms.uLmCalm },
};

/**
 * Hook for the engine/materials team. Called once for each material the kit creates.
 * A hook may chain onBeforeCompile; keep the existing one working.
 */
export type MaterialHook = (m: THREE.Material, info: { kind: 'opaque' | 'double' | 'glass' | 'custom' | 'asset'; landmark?: string }) => THREE.Material | void;
let hook: MaterialHook | null = null;
export function setMaterialHook(h: MaterialHook | null) { hook = h; }
export function applyMaterialHook(m: THREE.Material, info: Parameters<MaterialHook>[1]): THREE.Material {
  m.userData.landmarkKind = info.kind;
  if (info.kind !== 'asset' && info.kind !== 'custom') m.userData.shared = true;
  return (hook && hook(m, info)) || m;
}

const VERT_PARS = /* glsl */`
attribute vec4 lmColor;
attribute vec2 lmUv;
attribute vec3 lmInfo;
varying vec4 vLmColor;
varying vec2 vLmUv;
varying vec3 vLmInfo;
varying vec3 vLmWorld;
`;
const VERT_MAIN = /* glsl */`
vLmColor = lmColor;
vLmUv = lmUv;
vLmInfo = lmInfo;
{
  vec4 lmW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  lmW = instanceMatrix * lmW;
  vLmInfo.z += fract(float(gl_InstanceID) * 0.61803);
  #endif
  vLmWorld = (modelMatrix * lmW).xyz;
}
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uLmTable;
uniform float uLmNight, uLmWetU, uLmTime, uLmGlow, uLmDetail, uLmOccupancy;
uniform vec4 uLmShow;
uniform float uLmSharedWet;
uniform vec2 uLmCalm;
#define uLmWet uLmWetU
// Multiplier that holds authored light steady on screen as the game's exposure adapts.
// strength 0 = none, 1 = full. ref is the exposure at which the result is 1.
float lmExposure(float strength, float ref) {
#ifdef SR_LIT
  if (!srBound || strength <= 0.0) return 1.0;
  return clamp(pow(ref / max(srExposure, 0.25), strength), 0.05, 4.0);
#else
  return 1.0;
#endif
}
// Authored light in display units: 1.0 reads as a bright, unclipped surface at any exposure.
float lmDisplay() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.5) : 1.0;
#else
  return 0.75;
#endif
}
${CALM_GLSL}varying vec4 vLmColor;
varying vec2 vLmUv;
varying vec3 vLmInfo;
varying vec3 vLmWorld;

float lmH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lmN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lmH(i), lmH(i + vec2(1, 0)), f.x), mix(lmH(i + vec2(0, 1)), lmH(i + vec2(1, 1)), f.x), f.y);
}
// Antialiased band: 1 inside [c-h, c+h].
float lmBand(float x, float c, float h, float w) {
  float d = abs(x - c) - h;
  return clamp(0.5 - d / max(w, 1e-4), 0.0, 1.0);
}
vec3 lmHue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
vec4 lmT(int k, int row) { return texelFetch(uLmTable, ivec2(k, row), 0); }
// 0..1 where render's local reflection probes apply; 0 without them.
float lmProbeAt(vec3 p) {
#if defined(SR_BAKE_API) && defined(SR_LIT) && !defined(SR_NO_PROBES) && !defined(SR_LOCAL_ENV)
  return srSecondary > 0.5 ? 0.0 : srProbeCover(p);
#else
  return 0.0;
#endif
}
`;

const FRAG_MAIN = /* glsl */`
int lmRow = int(vLmInfo.x + 0.5);
vec4 t0 = lmT(0, lmRow), t1 = lmT(1, lmRow), t2 = lmT(2, lmRow), t3 = lmT(3, lmRow);
vec4 t4 = lmT(4, lmRow), t5 = lmT(5, lmRow), t6 = lmT(6, lmRow), t7 = lmT(7, lmRow), t8 = lmT(8, lmRow);
float lmRough = t0.x, lmMetal = t0.y, lmVar = t0.w;
int lmPat = int(t0.z + 0.5);
float lmGrime = t4.z, lmRelief = t4.w, lmSeed = t4.y + vLmInfo.z * 31.0;
vec2 lmCell = t1.xy;
vec2 lmG = vLmUv / lmCell;
vec2 lmW = max(fwidth(lmG), vec2(1e-5));
float lmPx = max(lmW.x, lmW.y);
// 1 when cells are well resolved, 0 when subpixel.
float lmAA = (1.0 - smoothstep(0.25, 0.8, lmPx)) * (uLmDetail > 0.5 ? 1.0 : 0.6);
vec2 lmId = floor(lmG), lmF = fract(lmG);
float lmMetre = max(fwidth(vLmUv.x), fwidth(vLmUv.y));

// Tangent frame from derivatives.
vec3 lmN0 = normalize(normal);
vec3 lmDp1 = dFdx(-vViewPosition), lmDp2 = dFdy(-vViewPosition);
vec2 lmDu1 = dFdx(vLmUv), lmDu2 = dFdy(vLmUv);
vec3 lmP2 = cross(lmDp2, lmN0), lmP1 = cross(lmN0, lmDp1);
vec3 lmTg = lmP2 * lmDu1.x + lmP1 * lmDu2.x;
vec3 lmBt = lmP2 * lmDu1.y + lmP1 * lmDu2.y;
float lmInv = inversesqrt(max(max(dot(lmTg, lmTg), dot(lmBt, lmBt)), 1e-20));
lmTg *= lmInv; lmBt *= lmInv;

vec3 lmCol = vLmColor.rgb;
vec2 lmNw = vLmUv + vLmInfo.z * 17.0;
float lmMacro = lmN(lmNw * 0.11) * 0.6 + lmN(lmNw * 0.53) * 0.4;
float lmFineK = 1.0 - smoothstep(0.01, 0.06, lmMetre);
float lmFine = lmFineK > 0.0 ? lmN(lmNw * 9.0) * 0.6 + lmN(lmNw * 31.0) * 0.4 : 0.5;
vec3 lmWorldN = inverseTransformDirection(lmN0, viewMatrix);
float lmVert = 1.0 - abs(lmWorldN.y);
float lmGlass = 0.0;      // glass coverage
float lmOcc = 1.0;        // pattern occlusion
vec2 lmBump = vec2(0.0);  // tangent-space tilt
float lmAlbK = 1.0 + (lmMacro - 0.5) * 0.5 * lmVar + (lmFine - 0.5) * 0.35 * lmVar * lmFineK;
vec3 lmSecond = t2.rgb;
float lmR = lmH(lmId + lmSeed);
// Share of this fragment's reflection that comes from local probes. Fade invented reflections with 1.0 - lmProbe.
float lmProbe = t8.z > 0.5 ? 0.0 : lmProbeAt(vLmWorld);

if (lmPat == 1) { // concrete
  float st = lmN(vec2(lmNw.x * 1.3, lmNw.y * 0.12));
  lmAlbK *= 1.0 - lmGrime * 0.5 * smoothstep(0.45, 0.9, st) * lmVert;
  lmBump = (vec2(lmN(lmNw * 3.0), lmN(lmNw * 3.0 + 9.0)) - 0.5) * 0.12 * lmRelief * lmAA;
} else if (lmPat == 2 || lmPat == 3 || lmPat == 4 || lmPat == 10 || lmPat == 11) {
  if (lmPat == 2 || lmPat == 10 || lmPat == 11) {
    float off = lmPat == 11 ? lmH(vec2(lmId.y, lmSeed)) : mod(lmId.y, 2.0) * 0.5;
    lmG.x += off; lmId = floor(lmG); lmF = fract(lmG); lmR = lmH(lmId + lmSeed);
  }
  vec2 e = min(lmF, 1.0 - lmF) * lmCell; // metres to seam
  float seamW = lmPat == 3 ? 0.008 : (lmPat == 11 || lmPat == 10 ? 0.006 : 0.012);
  float seam = 1.0 - smoothstep(seamW, seamW + lmMetre * 1.2 + 0.004, min(e.x, e.y));
  float seamAvg = clamp(2.0 * seamW * (1.0 / lmCell.x + 1.0 / lmCell.y), 0.0, 0.5);
  seam = mix(seamAvg, seam, lmAA * (1.0 - smoothstep(seamW * 3.0, seamW * 12.0, lmMetre)));
  lmAlbK *= 1.0 + (lmR - 0.5) * 0.4 * lmVar * lmAA;
  lmAlbK *= 1.0 - seam * (lmPat == 3 ? 0.45 : 0.5);
  lmRough += (lmR - 0.5) * 0.15 * lmVar;
  vec2 dir = (lmF - 0.5) * 2.0;
  if (lmPat == 10) { // barrel/flat roof tiles
    lmBump = vec2(dir.x * 0.5, -0.25) * lmRelief * lmAA;
    lmAlbK *= mix(0.9, 0.72 + 0.35 * lmF.y * (1.0 - abs(dir.x) * 0.5), lmAA);
  } else if (lmPat == 3) {
    lmBump = (vec2(lmR, lmH(lmId * 1.7 + 3.1)) - 0.5) * 0.03 * lmRelief;
  } else {
    float bev = (1.0 - smoothstep(0.0, 0.03 + lmMetre, min(e.x, e.y))) * lmAA;
    lmBump = (e.x < e.y ? vec2(sign(dir.x), 0.0) : vec2(0.0, sign(dir.y))) * bev * 0.5 * lmRelief;
  }
  if (lmPat == 2) lmAlbK *= 1.0 - lmGrime * 0.35 * smoothstep(0.5, 0.95, lmN(vec2(lmNw.x * 1.7, lmNw.y * 0.15))) * lmVert;
} else if (lmPat == 5 || lmPat == 6) {
  bool curtain = lmPat == 6;
  vec2 half_ = t1.zw * 0.5;
  vec2 c = vec2(0.5, 0.5 + t5.x);
  vec2 inner = lmF;
  float gx = lmBand(inner.x, c.x, half_.x, lmW.x), gy = lmBand(inner.y, c.y, half_.y, lmW.y);
  lmGlass = mix(t1.z * t1.w, gx * gy, lmAA);
  // position inside the pane 0..1
  vec2 pf = clamp((inner - (c - half_)) / t1.zw, 0.0, 1.0);
  vec3 wall = curtain ? lmSecond : lmCol * lmAlbK;
  vec3 glassC = curtain ? lmCol : lmSecond;
  // interior: view ray in tangent space hitting a back wall
  vec3 V = normalize(vViewPosition);
  vec3 rv = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.15));
  vec2 room = (pf - 0.5) * 2.0 + rv.xy / rv.z * 0.9;
  float back = max(abs(room.x), abs(room.y));
  float inter = back < 1.0 ? 0.55 : (abs(room.y) > abs(room.x) ? (room.y > 0.0 ? 0.85 : 0.35) : 0.45);
  inter = mix(0.55, inter, lmAA);
  float blind = step(curtain ? 0.93 : 0.85, lmH(lmId + lmSeed * 1.3)) * step(1.0 - lmH(lmId + 4.4) * 0.7, pf.y) * lmAA;
  vec3 pane = glassC * (0.75 + 0.5 * inter) * (1.0 + (lmR - 0.5) * 0.8 * lmVar);
  pane = mix(pane, vec3(0.3, 0.29, 0.27), blind * 0.4);
  lmSecond = vec3(inter, blind, 0.0); // reused by glow below
  if (!curtain) {
    // reveal shadow at the head of the window and a sill
    float rev = smoothstep(0.7, 1.0, pf.y) * lmAA;
    lmOcc = 1.0 - rev * 0.45 * lmRelief * lmGlass - (1.0 - smoothstep(0.0, 0.12, min(pf.x, 1.0 - pf.x))) * 0.2 * lmAA * lmGlass;
    float below = (1.0 - step(c.y - half_.y, lmF.y)) * gx;
    wall *= 1.0 - below * lmGrime * 0.6 * lmAA * lmN(vec2(lmNw.x * 6.0, lmId.y));
    float sillY = c.y - half_.y - 0.08 / lmCell.y;
    float sill = lmBand(lmF.y, sillY, 0.06 / lmCell.y, lmW.y) * lmBand(lmF.x, 0.5, half_.x + 0.08 / lmCell.x, lmW.x) * lmAA;
    wall *= 1.0 + sill * 0.2;
    // muntin
    float mun = lmBand(pf.x, 0.5, 0.025 / (lmCell.x * t1.z), lmW.x / t1.z) * lmAA;
    lmGlass *= 1.0 - mun * 0.9;
    wall = mix(wall, wall * 0.6, mun * gy);
  } else {
    // slab line and spandrel shading
    float sp = lmF.y < c.y ? lmF.y : lmF.y - 1.0;
    lmOcc = 1.0 - 0.25 * lmRelief * lmAA * (1.0 - smoothstep(0.0, 0.06, pf.y + (1.0 - gx))) ;
    wall *= mix(1.0, 0.85 + 0.3 * smoothstep(-0.1, 0.1, sp), lmAA);
  }
  bool coated = t8.w > 0.5;
  if (coated) {
    // One room spans several panes; reflections stay coherent across the facade.
    float rw = max(1.0, floor(7.0 / lmCell.x + 0.5));
    vec2 rid = vec2(floor(lmId.x / rw), floor(lmId.y));
    float rr2 = lmH(rid + lmSeed);
    vec2 rp = vec2(fract(lmG.x / rw), pf.y);
    vec2 rm = (rp - 0.5) * 2.0 + rv.xy / rv.z * vec2(0.5, 0.8);
    float depthK = 0.8 + 0.25 * smoothstep(-1.0, 1.2, rm.y);
    depthK = mix(0.92, depthK, lmAA);
    float sheer = step(0.82, rr2) * step(0.55, pf.y) * lmAA;
    pane = glassC * depthK * (1.0 + (lmR - 0.5) * 0.25 * lmVar + (rr2 - 0.5) * 0.3 * lmVar);
    pane = mix(pane, glassC * 1.6 + 0.04, sheer * 0.35);
    blind = sheer * 0.3;
    lmSecond = vec3(clamp(mix(0.55, 0.5 + 0.3 * rm.y, lmAA), 0.0, 1.0), 0.0, 0.0);
  }
  lmCol = mix(wall, pane, lmGlass);
  lmAlbK = 1.0;
  float wallR = curtain ? t0.x + 0.05 : t0.x;
  float wallM = curtain ? max(t0.y, 0.5) : t0.y;
  lmRough = mix(wallR, 0.07 + 0.08 * lmR * lmVar + blind * 0.1, lmGlass);
  lmMetal = mix(wallM, t2.w * (1.0 - blind * 0.5), lmGlass);
  lmBump = (vec2(lmH(lmId + 1.3), lmH(lmId + 7.7)) - 0.5) * 0.06 * lmRelief * lmGlass * mix(0.3, 1.0, lmAA)
         + (pf - 0.5) * 0.03 * lmRelief * lmGlass * lmAA;
  if (coated) {
    float coat = clamp(t2.w * 0.8 + 0.35 * pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0), 0.0, 1.0);
    lmRough = mix(wallR, 0.06 + 0.03 * lmR, lmGlass);
    lmMetal = mix(curtain ? wallM * 0.8 : wallM, coat, lmGlass);
    vec2 wave = vec2(lmN(lmNw * 0.05), lmN(lmNw * 0.08 + 4.0)) - 0.5;
    lmBump = ((vec2(lmH(lmId + 1.3), lmH(lmId + 7.7)) - 0.5) * 0.018 * lmAA + wave * 0.02) * lmRelief * lmGlass;
  }
} else if (lmPat == 7 || lmPat == 8) {
  float a = lmPat == 7 ? lmF.x : lmF.y, w = lmPat == 7 ? lmW.x : lmW.y;
  float k = mix(t1.z, lmBand(a, 0.5, t1.z * 0.5, w), lmAA);
  float edge = (a - 0.5) / max(t1.z * 0.5, 0.01);
  lmCol = mix(lmSecond, lmCol, k);
  lmOcc = mix(1.0 - 0.3 * lmRelief, 1.0, k);
  float tilt = clamp(edge, -1.0, 1.0) * smoothstep(0.6, 1.0, abs(edge)) * 0.7 * lmRelief * lmAA * k;
  lmBump = lmPat == 7 ? vec2(tilt, 0.0) : vec2(0.0, tilt + (1.0 - k) * 0.0 - 0.15 * lmAA);
  lmGlass = -1.0 + (1.0 - k); // negative marks: glow applies in gaps
} else if (lmPat == 9) {
  vec2 q = lmNw / lmCell.x;
  float n1 = lmN(q * 0.35), n2 = lmN(q * 1.7 + 3.0), n3 = lmN(q * 5.0 + 8.0);
  float leaf = n1 * 0.35 + n2 * 0.4 + n3 * 0.25;
  float k = 1.0 - smoothstep(0.6, 2.5, lmPx);
  lmCol = mix(lmCol * vec3(0.75, 0.85, 0.7), lmCol * vec3(1.25, 1.2, 0.8), n1) ;
  lmAlbK = mix(0.85, 0.45 + 1.1 * leaf, k);
  lmOcc = mix(0.9, 0.6 + 0.5 * leaf, k);
  lmBump = (vec2(n2, n3) - 0.5) * 1.6 * lmRelief * k;
} else if (lmPat == 12) {
  vec2 q = lmNw / lmCell.x + vec2(uLmTime * 0.15, uLmTime * 0.1);
  vec2 q2 = lmNw / lmCell.x * 2.3 - vec2(uLmTime * 0.2, -uLmTime * 0.12);
  lmBump = (vec2(lmN(q), lmN(q + 5.2)) - 0.5 + (vec2(lmN(q2), lmN(q2 + 1.7)) - 0.5) * 0.5) * 0.35 * lmRelief;
  lmAlbK = 1.0; lmMetal = t2.w * 0.6;
} else if (lmPat == 13) { // triangulated glazing; color = glass
  vec2 g = vec2(lmG.x + lmG.y * 0.5, lmG.y);
  vec2 f = fract(g); float tri = step(f.x, f.y);
  lmId = floor(g) + tri * 0.5; lmR = lmH(lmId * 2.0 + lmSeed);
  float e = min(min(f.x, f.y), abs(f.x - f.y) * 0.7);
  float bw = (1.0 - t1.z) * 0.35;
  float gl = smoothstep(bw, bw + lmPx, e);
  lmGlass = mix(t1.z, gl, lmAA);
  vec3 pane = lmCol * (1.0 + (lmR - 0.5) * 0.8 * lmVar);
  lmCol = mix(lmSecond, pane, lmGlass);
  lmAlbK = 1.0;
  lmRough = mix(t0.x, 0.1, lmGlass); lmMetal = mix(t0.y, t2.w, lmGlass);
  lmBump = (vec2(lmR, lmH(lmId + 2.2)) - 0.5) * 0.05 * lmRelief * lmGlass;
  lmSecond = vec3(0.6, 0.0, 0.0);
} else if (lmPat == 14) {
  lmRough += (lmN(vec2(lmNw.x * 0.5, lmNw.y * 20.0)) - 0.5) * 0.12;
  lmAlbK = 1.0 + (lmMacro - 0.5) * 0.3 * lmVar;
} else {
  lmAlbK *= 1.0 - lmGrime * 0.4 * smoothstep(0.55, 0.95, lmN(vec2(lmNw.x * 1.5, lmNw.y * 0.12))) * lmVert;
}
lmCol *= lmAlbK;

// Emission
vec3 lmEmit = vec3(0.0);
int lmMode = int(floor(t3.w + 0.5));
if (lmMode >= 0) {
  float on = max(uLmNight, t5.w) * vLmInfo.y;
  if (on > 0.001) {
    float gl = clamp(lmGlass, 0.0, 1.0);
    if (lmMode == 0) {
      float m = lmPat == 7 || lmPat == 8 ? lmGlass + 1.0 : (gl > 0.0 || lmPat == 5 || lmPat == 6 || lmPat == 13 ? gl : 1.0);
      lmEmit = t3.rgb * m;
    } else if (lmMode == 1) {
      float lit = clamp(t4.x * uLmOccupancy, 0.0, 1.0);
      vec2 roomId = vec2(floor(lmId.x / t7.w), lmId.y);
      float rr = t7.w > 1.0 ? lmH(roomId + lmSeed) : lmR;
      vec2 grp = t7.w > 1.0 ? roomId : vec2(floor(lmId.x / max(t7.z, 1.0) + lmH(vec2(lmId.y, lmSeed)) * 3.0), lmId.y);
      float rg = lmH(grp + lmSeed + 11.0);
      float floorK = 0.55 + 0.9 * lmH(vec2(lmId.y * 0.77, lmSeed));
      float l = step(mix(rg, rr, 0.25), lit * floorK);
      float tone = lmH(grp + 5.0 + lmSeed);
      vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.7, 1.0, tone) * 0.8) * (0.35 + 0.9 * lmH(roomId + 21.0));
      float shade = lmGlass >= 0.0 && (lmPat == 5 || lmPat == 6 || lmPat == 13) ? (0.5 + lmSecond.x) * (1.0 - lmSecond.y * 0.5) : 1.0;
      float m = (lmPat == 5 || lmPat == 6 || lmPat == 13) ? gl : (lmPat == 7 || lmPat == 8 ? lmGlass + 1.0 : 1.0);
      // Far away or at grazing angles keep a coarser block pattern instead of a flat wash.
      vec2 fs = exp2(max(ceil(log2(max(lmW * 2.2, vec2(1e-3)))), 0.0));
      vec2 fg = lmG / fs - 0.5;
      vec2 fid = floor(fg), ffr = fract(fg);
      float fk = 0.0;
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(float(k & 1), float(k >> 1));
        vec2 wgt = mix(1.0 - ffr, ffr, o);
        fk += wgt.x * wgt.y * smoothstep(0.0, 1.0, (lit - lmH(fid + o + lmSeed * 3.1)) * 6.0 + 0.5);
      }
      float graze = mix(1.0, 0.55, smoothstep(2.0, 8.0, lmW.x / lmW.y));
      vec3 avg = mix(t3.rgb, t6.rgb, 0.1) * fk * 0.8 * graze;
      float farAA = 1.0 - smoothstep(0.4, 0.9, max(lmW.y, lmW.x / max(t7.w > 1.0 ? t7.w : t7.z * 0.7, 1.0)));
      lmEmit = mix(avg, lc * l * shade, max(lmAA, farAA)) * m;
    } else if (lmMode == 2) {
      float hgt = max(vLmUv.y - t5.y, 0.0) / max(t5.z, 0.1);
      float fall = (t8.x + 1.1 * exp(-hgt * 1.8)) * (t8.y > 0.5 ? 1.0 - smoothstep(0.5, 0.8, lmWorldN.y) : 1.0);
      lmEmit = t3.rgb * lmCol * fall * (1.0 - gl * 0.85) * lmOcc;
    } else if (lmMode == 3) {
      float tt = uLmTime * 0.08 * t7.x;
      float ph = vLmInfo.z;
      float hue = fract(tt * 0.35 + ph * 0.35 + 0.15 * sin(tt + ph * 6.283));
      float wave = 0.55 + 0.45 * sin(ph * 12.0 - uLmTime * 1.5 * t7.x);
      float spark = 0.75 + 0.5 * step(0.7, lmH(floor(vLmUv * 1.5) + floor(uLmTime * 3.0)));
      vec3 hc = mix(mix(lmHue(hue), vec3(1.0), 0.12), uLmShow.rgb, uLmShow.a);
      lmEmit = hc * max(t3.r, max(t3.g, t3.b)) * wave * spark * (0.35 + 1.2 * lmCol);
    } else {
      float w = fract(vLmInfo.z * 3.0 - uLmTime * 0.25 * t7.x);
      lmEmit = mix(t6.rgb * 0.35, t3.rgb, smoothstep(0.6, 1.0, w));
    }
    lmEmit *= on * uLmGlow;
  }
}

// Rain
float lmWetK = uLmWet * (1.0 - uLmSharedWet) * t7.y * (lmPat == 12 ? 0.0 : 1.0);
if (lmWetK > 0.0) {
  float up = smoothstep(0.6, 0.95, lmWorldN.y);
  float puddle = up * smoothstep(0.45, 0.6, lmN(vLmWorld.xz * 0.35) * 0.7 + lmN(vLmWorld.xz * 1.7) * 0.3);
  float porous = (1.0 - lmMetal) * smoothstep(0.3, 0.8, lmRough);
  float k = lmWetK * mix(0.45, 1.0, up) * step(-0.3, lmWorldN.y);
  lmCol *= 1.0 - 0.4 * porous * k;
  lmRough = mix(lmRough, mix(min(lmRough, 0.28), 0.06, puddle), k);
  lmBump *= 1.0 - puddle * k;
}

diffuseColor.rgb = lmCol;
diffuseColor.a = t6.w;
if (t6.w < 1.0) {
  float fr = pow(1.0 - clamp(dot(lmN0, normalize(vViewPosition)), 0.0, 1.0), 4.0);
  diffuseColor.a = clamp(t6.w + fr * 0.6 + (lmPat == 13 || lmPat == 6 || lmPat == 5 ? (1.0 - clamp(lmGlass, 0.0, 1.0)) : 0.0), 0.0, 1.0);
}
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
// Without image-based lighting, metals render black.
lmMetal *= 0.35; lmRough = max(lmRough, 0.3);
#endif
roughnessFactor = clamp(lmRough, 0.04, 1.0);
metalnessFactor = clamp(lmMetal, 0.0, 1.0);
normal = normalize(lmN0 + lmTg * lmBump.x + lmBt * lmBump.y);
totalEmissiveRadiance += lmEmit;
float lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef SR_LIT
srWetMask = lmPat == 12 ? 0.0 : t7.y;
srPorosity = (1.0 - clamp(lmMetal, 0.0, 1.0)) * smoothstep(0.2, 0.9, lmRough);
srSkyVis = vLmColor.a;
if (t8.z > 0.0) { srIndoorMix = t8.z; srLocalIrradiance = lmT(9, lmRow).rgb * t8.z; }
#else
if (t8.z > 0.0) totalEmissiveRadiance += lmCol * lmT(9, lmRow).rgb * t8.z * 0.3 * lmAO;
#endif
//LM_CUSTOM
//LM_PROBE
`;

// Runs after custom code. Probes never change authored roughness or pane variation.
const PROBE_POST = /* glsl */`
#if defined(SR_BAKE_API) && defined(SR_LIT)
lmProbe *= 1.0 - srIndoorMix;
#endif
`;
// Restrain night emission, easing the brightest values most.
const CALM = /* glsl */`
if (uLmCalm.y > 0.0 && uLmNight > 0.0) {
  vec3 e = totalEmissiveRadiance * uLmCalm.x;
  float k = lmExposure(1.0, 1.0), pk = max(e.r, max(e.g, e.b)) / k;
  e /= 1.0 + max(pk - uLmCalm.y, 0.0) / (uLmCalm.y * 2.0);
  totalEmissiveRadiance = mix(totalEmissiveRadiance, e, uLmNight);
}
`;
// Alpha blending scales reflections by opacity; restore part of that on dielectric glass where probes apply.
// Metallic glass already reflects strongly.
const PROBE_GLASS = /* glsl */`
if (lmProbe > 0.0) reflectedLight.indirectSpecular *= mix(1.0, min(1.0 / max(diffuseColor.a, 0.1), 2.5), 0.6 * lmProbe * (1.0 - smoothstep(0.25, 0.4, roughnessFactor)) * (1.0 - smoothstep(0.3, 0.7, metalnessFactor)));
`;

const FRAG_AO = /* glsl */`
#ifdef SR_LIT
float lmAOi = clamp(lmOcc, 0.0, 1.0);
#else
float lmAOi = lmAO;
#endif
reflectedLight.indirectDiffuse *= lmAOi;
reflectedLight.directDiffuse *= mix(1.0, lmAO, 0.45);
reflectedLight.indirectSpecular *= mix(lmAOi, 1.0, 0.25 * (1.0 - roughnessFactor));
`;

/** Stops of auto exposure, for extensions that declare `uniform float uLmEv;`. Bound here so worker builds get it live. */
const evUniform: THREE.IUniform<number> = { get value() { return adaptedEv.ev; }, set value(_v: number) {} };
export function uberUniforms(): Record<string, THREE.IUniform> {
  const { uLmWet, ...rest } = landmarkUniforms;
  return { ...rest, uLmWetU: uLmWet };
}
const injectAfter = (src: string, chunk: string, code: string) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}\n`);

type Pass = 'opaque' | 'double' | 'glass';
const recipes = new WeakMap<THREE.Material, [Pass, string, UberExtension | undefined]>();
/** Copy of a kit material with scans and baked light enabled. Copies share one program. */
export function bakedVariant(base: THREE.Material, uniforms: Record<string, THREE.IUniform>, ownScans = true): THREE.Material | null {
  const r = recipes.get(base);
  if (!r) return null;
  const m = makeUber(r[0], r[1], r[2], uniforms, ownScans);
  Object.assign(m.userData, base.userData, { owned: true });
  return m;
}

const usesBake = (ext?: UberExtension) => !!ext && /\b(lm(Scan|Bake|MacroAt|S[01]\b)|uLmScanOn|uLmBakeK)/.test((ext.pars ?? '') + ext.code + (ext.lit ?? ''));

let shaderTier = 1;
const tiered = new Set<THREE.Material>();
/** Select the compile-time tier (LM_TIER: 0 low … 3 ultra) of extended materials that read it. */
export function setShaderTier(level: number) {
  if (level === shaderTier) return;
  shaderTier = level;
  for (const m of tiered) m.needsUpdate = true;
}
export const getShaderTier = () => shaderTier;

interface ShareGroup { ids: string[]; parts: ShareSource['after'][]; name: string; merged: Merged; usesBake: boolean; early: boolean }
type ShareHit = { group: ShareGroup; at: number; src: ShareSource };
let shares: Map<string, ShareHit> | null = null;
const shareHits = new WeakMap<UberExtension, ShareHit | null>();
/** Light the kit adds after the bay light for one extension. */
export const uberAfter = (e: UberExtension) => fullertonPart(e.id, Object.keys(e.uniforms ?? {}));
const same = (e: UberExtension, s: ShareSource) => {
  if (!(['pass', 'pars', 'code', 'lit', 'vertex', 'vertexPars', 'exposure', 'exposureRef', 'probes'] as const).every((k) => e[k] === s[k])
    || Object.keys(e.uniforms ?? {}).join() !== (s.uniforms ?? []).join() || !uniformsFit(e.pars ?? '', e.uniforms)) return false;
  const a = uberAfter(e);
  return a?.pars === s.after?.pars && a?.body === s.after?.body;
};
/** Extensions that fell back to their own program because they changed after groups.json was made. */
export const staleShares = new Set<string>();
/** The plain kit glass, as the last member of a wide glass group. */
let plainGlass: (ShareGroup & { at: number; baked?: boolean }) | null = null;
/** Let the listed groups of extensions share one program each. Extensions edited since the list was made keep their own. */
export function setUberShares(groups: Record<string, ShareSource[]> | null) {
  shares = groups && new Map();
  plainGlass = null;
  for (const [name, own] of Object.entries(groups ?? {})) {
    const host = !plainGlass && own[0]?.pass === 'glass' && own.some((e) => e.narrow !== undefined) && !own[0].baked;
    const list = host ? [...own, { id: '', pass: 'glass', code: '', uniforms: [], baked: false }] : own;
    const ex = list as UberExtension[];
    const group: ShareGroup = { ids: list.map((e) => e.id), parts: list.map((e) => (e as ShareSource).after), name, merged: mergeSources(list, PROBE_POST, list[0].pass === 'glass' ? PROBE_GLASS : ''), usesBake: ex.some(usesBake), early: ex.some((e) => /\blm(ScanMask|Bake|S[01]\b)/.test(e.code + (e.lit ?? ''))) };
    own.forEach((src, at) => shares!.set(src.id, { group, at, src }));
    if (host) plainGlass = { ...group, at: own.length, baked: false };
  }
  const g = cache.get('glass');
  if (g) g.needsUpdate = true;
}
let blankTex: THREE.IUniform | undefined;
function noTexture() {
  if (!blankTex) { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; blankTex = { value: t }; }
  return blankTex;
}
/** Other members may read bake inputs that exist only in the variant the group was made for. */
function shareFor(e: UberExtension | undefined, baked?: Record<string, THREE.IUniform>, key?: Pass) {
  if (!e) return key === 'glass' && !baked ? plainGlass : null;
  if (/^mbs-/.test(e.id)) return null;
  // Shared programs always carry the finish.
  const g = e && e.realism !== false && !baked?.uLmBakeDebug?.value ? shareOf(e) : null;
  return g && (g.baked === undefined || g.baked === !!baked) ? g : null;
}
function shareOf(e: UberExtension) {
  if (!shares) return null;
  let h = shareHits.get(e);
  if (h === undefined) { const s = shares.get(e.id); h = s && same(e, s.src) ? s : null; shareHits.set(e, h); if (s && !h) staleShares.add(e.id); }
  return h && { ...h.group, at: h.at, baked: h.src.baked };
}

function makeUber(key: Pass, id: string, ext?: UberExtension, baked?: Record<string, THREE.IUniform>, ownScans = false): THREE.Material {
  const usesTier = !!ext && /\bLM_TIER\b/.test([ext.pars, ext.code, ext.lit, ext.vertex, ext.vertexPars].join('\n'));
  const tierDef = () => (usesTier ? `#define LM_TIER ${shaderTier}\n` : '');
  const std = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  std.name = 'landmark-' + (ext ? id : key);
  if (key !== 'opaque') std.side = THREE.DoubleSide;
  if (key === 'glass') { std.transparent = true; std.depthWrite = false; }
  std.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uberUniforms(), ext?.uniforms, baked);
    const g = shareFor(ext, baked, key), bay0 = g ? sharedBayLit(g.ids, key, (at, code) => g.merged.rename[at](code)) : bayLit(ext ? id : '', key);
    const bay = fullertonFit(ext ? id : '', bay0, g ? { ids: g.ids, parts: g.parts, rename: g.merged.rename } : undefined, g || !ext?.uniforms ? undefined : Object.keys(ext.uniforms));
    if (bay) Object.assign(sh.uniforms, bayU);
    if (bay !== bay0) Object.assign(sh.uniforms, fullertonFitU);
    const bcd = bayClusterDay(ext ? id : '', g?.ids, g?.merged.rename);
    if (bcd) Object.assign(sh.uniforms, bayClusterDayU);
    // Shared programs prefix the name per member.
    for (const [, name] of (g ? g.merged.pars : ext?.pars)?.matchAll(/uniform float ((?:lmS\d+_)?uLmEv);/g) ?? []) { adaptedEv.wanted = true; sh.uniforms[name!] = evUniform; }
    const pre = (b: string) => (bay && baked ? b.replace(BAKE_PRE, () => BAKE_PRE + BAY_PRE(true)) : b);
    if (sharesSides(std)) patchSides(sh);
    if (g) {
      sh.uniforms.uLmSel = { value: g.at };
      for (const [k, u] of Object.entries(ext?.uniforms ?? {})) sh.uniforms[g.merged.uniforms[g.at][k]] = u;
      // An unbound sampler would share a texture unit with another one and disturb it.
      for (let k = 0; k < g.merged.textures; k++) sh.uniforms[`uLmTex${k}`] ??= noTexture();
      const M = g.merged;
      let v = injectAfter(injectAfter(sh.vertexShader, 'common', VERT_PARS + (baked ? BAKE_VERT_PARS : '')), 'project_vertex', VERT_MAIN + (baked ? BAKE_VERT : ''));
      if (M.vertexPars) v = injectAfter(injectAfter(v, 'common', 'uniform float uLmTime, uLmNight;\n' + M.vertexPars), 'begin_vertex', `{\n${M.vertex}\n}`);
      sh.vertexShader = injectAfter(v, 'common', `#define LM_TIER ${shaderTier}\n`);
      let f = injectAfter(sh.fragmentShader, 'lights_pars_begin', `#define LM_TIER ${shaderTier}\n` + FRAG_PARS + REAL_PARS + (baked ? BAKE_PARS : g.usesBake ? BAKE_OFF_PARS : '') + M.pars + (bay?.pars ?? ''));
      const custom = `vec4 lmU0 = lmT(10, lmRow), lmU1 = lmT(11, lmRow);\n${M.code}`;
      const body = !baked ? (g.early ? BAKE_OFF_PRE + custom : custom) : g.early ? BAKE_PRE + custom + BAKE_POST : custom + BAKE_PRE + BAKE_POST;
      const main = M.keep ? FRAG_MAIN.replace('float lmProbeK = lmProbe;', `float lmProbeK = ${M.keep} ? 0.0 : lmProbe;`) : FRAG_MAIN;
      f = injectAfter(f, 'emissivemap_fragment', main.replace('//LM_CUSTOM', () => pre(body)).replace('//LM_PROBE', () => (key === 'glass' ? '' : REAL_SURFACE) + M.post + CALM));
      sh.fragmentShader = injectAfter(f, 'aomap_fragment', (key === 'glass' ? '' : REAL_LIT) + FRAG_AO + M.lit + (bay?.lit ?? ''));
      if (bcd) sh.fragmentShader = bcd(sh.fragmentShader);
      return;
    }
    let v = injectAfter(injectAfter(sh.vertexShader, 'common', VERT_PARS + (baked ? BAKE_VERT_PARS : '')), 'project_vertex', VERT_MAIN + (baked ? BAKE_VERT : ''));
    if (ext?.vertex) v = injectAfter(injectAfter(v, 'common', 'uniform float uLmTime, uLmNight;\n' + (ext.vertexPars ?? '')), 'begin_vertex', `{\n${ext.vertex}\n}`);
    sh.vertexShader = injectAfter(v, 'common', tierDef());
    let f = injectAfter(sh.fragmentShader, 'lights_pars_begin', tierDef() + FRAG_PARS + REAL_PARS + (baked ? BAKE_PARS : usesBake(ext) ? BAKE_OFF_PARS : '') + (ext?.pars ?? '') + (bay?.pars ?? ''));
    const custom = ext ? `vec4 lmU0 = lmT(10, lmRow), lmU1 = lmT(11, lmRow);\n{\n${ext.code}\n}` : '';
    // Declare the bake inputs early only when custom code reads them; holding them across it costs registers.
    const early = !!ext && /\blm(ScanMask|Bake|S[01]\b)/.test(ext.code + (ext.lit ?? ''));
    const body = !baked ? (early ? BAKE_OFF_PRE + custom : custom) : early ? BAKE_PRE + custom + BAKE_POST : custom + BAKE_PRE + BAKE_POST;
    const debug = baked?.uLmBakeDebug?.value ? BAKE_LIT : '';
    const real = ext?.realism === false || key === 'glass' ? '' : REAL_SURFACE;
    f = injectAfter(f, 'emissivemap_fragment', FRAG_MAIN.replace('//LM_CUSTOM', () => pre(body)).replace('//LM_PROBE', (ext?.probes === false ? '' : PROBE_POST) + real + (ext?.exposure ? `totalEmissiveRadiance *= lmExposure(${ext.exposure.toFixed(3)}, ${(ext.exposureRef ?? 4).toFixed(3)});\n` : '') + CALM));
    sh.fragmentShader = injectAfter(f, 'aomap_fragment', (real ? REAL_LIT : '') + FRAG_AO + (key === 'glass' && !ext?.lit && ext?.probes !== false ? PROBE_GLASS : '') + (ext?.lit ? `{\n${ext.lit}\n}\n` : '') + (bay?.lit ?? '') + debug);
    if (bcd) sh.fragmentShader = bcd(sh.fragmentShader);
  };
  std.customProgramCacheKey = () => {
    const g = shareFor(ext, baked, key), sides = sharesSides(std) ? ':sides' : '';
    if (g) return `landmark-uber-1:share-${g.name}${baked ? ':baked' : ''}:t${shaderTier}${sides}`;
    return 'landmark-uber-1:' + (ext?.twin ?? id) + (baked ? (baked.uLmBakeDebug?.value ? ':baked-debug' : ':baked') : '') + (usesTier ? ':t' + shaderTier : '') + sides;
  };
  if (key === 'glass' && !/FLIP_SIDED|DOUBLE_SIDED/.test([ext?.pars, ext?.code, ext?.lit, ext?.vertex, ext?.vertexPars].join(''))) offerSides(std);
  // Keep render's automatic scan decorator off surfaces that carry their own.
  if (ownScans) std.userData.pbr = 'own';
  const m = applyMaterialHook(std, { kind: key });
  if (ext?.realism !== false) attachKitWear(m, key, ext);
  if (usesTier) { tiered.add(m); m.addEventListener('dispose', () => tiered.delete(m)); }
  if (!baked) recipes.set(m, [key, id, ext]);
  return m;
}

const cache = new Map<string, THREE.Material>();
/** Recipe of a kit material, and lookup of an extension already created. Used to move builds between threads. */
export const uberRecipe = (m: THREE.Material) => recipes.get(m);
export const findUber = (id: string) => cache.get('x:' + id);
export const uberReuse: { hook?: (ext: UberExtension) => void } = {};
/** The shared landmark material for a bucket. */
export function kitMaterial(key: 'opaque' | 'double' | 'glass'): THREE.Material {
  let m = cache.get(key);
  if (!m) { m = makeUber(key, ''); cache.set(key, m); }
  return m;
}

export interface UberExtension {
  /** Unique, stable id. */
  id: string;
  /** Id of another extension with the same source and pass, whose program this one shares. Only uniform values differ. */
  twin?: string;
  pass?: 'opaque' | 'double' | 'glass';
  /** Extra declarations (uniforms, functions). */
  pars?: string;
  /**
   * Runs after the standard surface is computed. Read/write: diffuseColor, roughnessFactor, metalnessFactor,
   * normal (view space), totalEmissiveRadiance, lmAO. Read: vLmUv (metres), vLmWorld, vLmInfo (.y glow, .z phase),
   * vLmColor, lmWorldN, lmGlass, lmProbe (0..1 local probe coverage), lmCalmGain(), lmExposure(strength, ref), lmDisplay(), uLmTime, uLmNight, uLmGlow, uLmShow, lmN(vec2), lmH(vec2), lmHue(float).
   * Scale emission by uLmNight * uLmGlow.
   */
  code: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Optional vertex displacement: modify `transformed` (object space). Attributes lmInfo, lmUv, lmColor, position, normal and uniforms uLmTime, uLmNight are available. Shadow maps do not follow it. */
  vertex?: string;
  vertexPars?: string;
  /** Set when `vertex` only writes varyings, so the mesh keeps the cheap shadow proxy. */
  vertexStatic?: boolean;
  /** 0..1 exposure compensation applied to the emission left by `code`. 1 holds on-screen brightness steady. */
  exposure?: number;
  /** Exposure at which that compensation is neutral. Default 4, a typical night exposure. */
  exposureRef?: number;
  /** false drops the kit's small boost to clear-glass reflections where local probes apply. Read `lmProbe` either way. */
  probes?: boolean;
  /** Strength of render's wear layer on this material. Default 1; `false` skips it. */
  wear?: number | false;
  /** false drops the whole shared finish: wear, colour calibration and daylight bounce. */
  realism?: false;
  /** Weight of the shared daylight bounce, 0..1. Default 1. Lower it where the extension adds fill of its own. */
  bounce?: number;
  /** Runs after lighting and occlusion. Read/write reflectedLight.{directDiffuse,directSpecular,indirectDiffuse,indirectSpecular} and totalEmissiveRadiance. */
  lit?: string;
}
/** Extended copy of the shared material. Pass as `uber` in a SurfaceSpec; each extension costs one draw call. */
export function extendUber(ext: UberExtension): THREE.Material {
  let m = cache.get('x:' + ext.id);
  if (m) uberReuse.hook?.(ext);
  if (!m) { m = makeUber(ext.pass ?? 'opaque', ext.id, ext); m.userData.uber = true; if (usesBake(ext)) m.userData.lmBaked = true; if (ext.vertex && !ext.vertexStatic) { m.userData.deformed = true; if (!/\btransformed\b/.test(ext.vertex)) m.userData.lmFixed = true; } cache.set('x:' + ext.id, m); }
  return m;
}

/** Common physically plausible starting points. Spread and override: surface({ ...PRESETS.concrete, color: 0x999999 }). */
export const PRESETS = {
  concrete: { color: 0x9a968e, pattern: 'concrete' },
  whitePaint: { color: 0xd4d1c8, roughness: 0.7, grime: 0.15 },
  plaster: { color: 0xcfc8b8, roughness: 0.85, variation: 0.25, grime: 0.2 },
  granite: { color: 0x8d8a86, pattern: 'stone', roughness: 0.6 },
  darkStone: { color: 0x4a4a4c, pattern: 'stone', roughness: 0.5 },
  aluminium: { color: 0xb4b8bc, pattern: 'panels', metalness: 0.8, roughness: 0.38 },
  steel: { color: 0xa8acb0, pattern: 'brushed', metalness: 1, roughness: 0.32 },
  paintedSteel: { color: 0xc8c8c4, roughness: 0.45, metalness: 0.1 },
  darkMetal: { color: 0x33363a, roughness: 0.45, metalness: 0.7 },
  bronze: { color: 0x8a6a48, roughness: 0.35, metalness: 1 },
  gold: { color: 0xc8a050, roughness: 0.3, metalness: 1 },
  curtainBlue: { color: 0x6f8797, pattern: 'curtain', glow: { mode: 'windows', lit: 0.35 } },
  curtainGrey: { color: 0x7c8288, pattern: 'curtain', glow: { mode: 'windows', lit: 0.35 } },
  clearGlass: { color: 0x9fb4b8, roughness: 0.05, metalness: 0.3, opacity: 0.25, variation: 0 },
  roofDeck: { color: 0x77746e, pattern: 'concrete', cell: [4, 4] },
  paving: { color: 0x8f8b84, pattern: 'tiles', roughness: 0.75 },
  timber: { color: 0x8a6446, pattern: 'planks' },
  terracotta: { color: 0x9a4e32, pattern: 'roof' },
  foliage: { color: 0x4c6a2e, pattern: 'foliage' },
  lawn: { color: 0x55702f, pattern: 'foliage', cell: [0.15, 0.15], relief: 0.4 },
  poolWater: { color: 0x2f6f80, pattern: 'water' },
  warmLight: { color: 0x403830, glow: { mode: 'emit', color: 0xffc98a, intensity: 2.5 } },
} satisfies Record<string, SurfaceSpec>;

/** Adds night gating (and fallback wetness) to a textured standard material, e.g. from a glb or a sign atlas. */
export function patchStandard(mat: THREE.Material, opts: { alwaysOn?: boolean; wet?: boolean } = {}) {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial) return;
  const gate = opts.alwaysOn ? 'uLmGlow * lmCalmGain()' : 'uLmNight * uLmGlow * lmCalmGain()';
  const wet = opts.wet !== false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uLmNight: landmarkUniforms.uLmNight, uLmWet: landmarkUniforms.uLmWet, uLmGlow: landmarkUniforms.uLmGlow });
    sh.uniforms.uLmSharedWet = landmarkUniforms.uLmSharedWet; sh.uniforms.uLmCalm = landmarkUniforms.uLmCalm;
    sh.fragmentShader = injectAfter(injectAfter(sh.fragmentShader, 'common', 'uniform float uLmNight, uLmWet, uLmGlow, uLmSharedWet; uniform vec2 uLmCalm;\n' + CALM_GLSL), 'emissivemap_fragment', `{
${wet ? `{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float k = uLmWet * mix(0.45, 1.0, smoothstep(0.6, 0.95, wn.y)) * step(-0.3, wn.y) * (1.0 - uLmSharedWet);
  diffuseColor.rgb *= 1.0 - 0.35 * k * (1.0 - metalnessFactor);
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.25), k);
}` : ''}
  totalEmissiveRadiance *= ${gate};
}`);
  };
  m.customProgramCacheKey = () => `landmark-std-1:${gate}:${wet}`;
}
