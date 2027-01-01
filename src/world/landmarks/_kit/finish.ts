// Shared photographic finish for kit materials: render's wear layer, albedo calibration and street-level bounce.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import { canWear, wearChunk, WEAR_SPEC } from '../../../render/materials/wear/attach';
import { WEAR_AUTO } from '../../../render/materials/wear/glsl';
import { wearClass, type WearPresetName } from '../../../render/materials/wear/presets';
import { wearLite, wearUniforms } from '../../../render/materials/wear/state';

export interface Realism {
  /** Strength of render's roughness breakup and wear. 1 = well kept, 0 = off. */
  wear: number;
  /** Strength of the albedo calibration, 0 = off. */
  grade: number;
  /** Strength of the street-level daylight bounce, 0 = off. */
  bounce: number;
  /** Saturation kept by strongly coloured albedo at full grade. Muted colours stay as they are. */
  saturation: number;
  /** Warm (+) or cool (-) shift of albedo at full grade. */
  warmth: number;
}

export const REALISM: Readonly<Realism> = { wear: 1, grade: 1, bounce: 1, saturation: 0.8, warmth: 0 };

/** World height of the street. Every landmark stands on this datum. */
const GROUND = 4;

export const realismUniforms = {
  /** x wear, y grade, z bounce. All zero leaves surfaces as authored. */
  uLmReal: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** x saturation, y warmth. */
  uLmGrade: { value: new THREE.Vector4(1, 0, 0, 0) },
};

const ORDER = ['wear', 'grade', 'bounce', 'saturation', 'warmth'] as const;

/** `lmreal=0` turns the finish off. `lmreal=1,0,0.5` sets wear, grade and bounce, optionally followed by saturation and warmth. */
export function realismFrom(q: string | null): Realism {
  const r: Realism = { ...REALISM };
  if (q === null || q === '') return r;
  if (q === '0') return { ...r, wear: 0, grade: 0, bounce: 0 };
  q.split(',').forEach((s, i) => { const v = Number(s); if (s !== '' && isFinite(v) && i < ORDER.length) r[ORDER[i]] = v; });
  return r;
}

let wearOn = false;
type WearExt = { id: string; wear?: number | false };
/** Materials made while modules load, before the host turns the finish on. */
const waiting: [THREE.Material, string, WearExt | undefined][] = [];
/** Apply the finish. The host calls this before building landmarks. */
export function setRealism(r: Realism, wear = true) {
  realismUniforms.uLmReal.value.set(r.wear, r.grade, r.bounce, 0);
  realismUniforms.uLmGrade.value.set(r.saturation, r.warmth, 0, 0);
  wearOn = wear && r.wear > 0;
  if (wearOn) for (const w of waiting.splice(0)) attachKitWear(...w);
}

type Cls = WearPresetName | 'none';
const BY_PATTERN: Record<string, Cls> = {
  concrete: 'concrete', stone: 'stone', tiles: 'tile', roof: 'tile', planks: 'wood', brushed: 'metal', foliage: 'none', water: 'none',
};
const BY_SCAN: Record<string, Cls> = {
  'shanghai-plaster': 'stone', 'cast-stone': 'stone', granite: 'stone', render: 'paint', concrete: 'concrete', paving: 'stone',
  'clay-tile': 'tile', 'metal-brushed': 'metal', 'metal-painted': 'paint', timber: 'wood', membrane: 'none', fabric: 'none',
};

export interface FinishFields {
  /** Class for render's shared wear layer, or false to skip it. Default: from `scan` and `pattern`. */
  wearClass?: WearPresetName | false;
  /** Strength of that layer on this surface. Default 1. */
  wearStrength?: number;
  /** Weight of the whole shared finish (wear and colour calibration). Default 1, 0 keeps the surface as authored. */
  realism?: number;
  /** Weight of the daylight bounce on this surface, 0..1. Default 1. Multiplies the extension's `bounce`. */
  bounce?: number;
}

/** Per-surface row for the finish: wear class, wear strength, calibration weight, 1 when the class was chosen by hand. */
export function finishRow(s: FinishFields & { pattern?: string; scan?: string }, lamp: boolean): number[] {
  const c: Cls = s.wearClass === false ? 'none' : s.wearClass ?? (lamp ? 'none' : (s.scan && BY_SCAN[s.scan]) || BY_PATTERN[s.pattern ?? 'plain'] || 'auto');
  const k = s.realism ?? 1;
  return [c === 'none' ? -1 : c === 'auto' ? WEAR_AUTO : wearClass(c), (s.wearStrength ?? 1) * k, k, s.wearClass ? 1 : 0];
}

const select = (custom: boolean, k: number) => /* glsl */`
WearOut wearO;
{
  vec4 lmFin = lmT(14, lmRow);
  WearIn w = wearInput(int(floor(lmFin.x + 0.5)), vLmWorld, lmWorldN);
  w.k = uLmReal.x * lmFin.y * ${k.toFixed(2)};
  float lmUp = vLmWorld.y - ${GROUND.toFixed(1)};
  // Raised upward faces may be decks or plazas, so leave their height unknown.
  w.above = lmUp < -0.3 || (lmUp > 0.25 && lmWorldN.y > 0.6) ? -1.0 : max(lmUp, 0.0);
#ifdef SR_LIT
  w.indoor = clamp(srIndoorMix, 0.0, 1.0);
#else
  w.indoor = clamp(t8.z, 0.0, 1.0);
#endif
  // Sheltered surfaces stay cleaner.
  w.indoor = max(w.indoor, 0.6 * (1.0 - clamp(t7.y, 0.0, 1.0)));
  if (w.cls >= 0 && lmFin.w < 0.5) {
    ${custom ? `// Custom shaders repurpose the kit's fields, so judge by the surface they produce.
    vec3 lmC = diffuseColor.rgb;
    if (lmC.g > lmC.r * 1.15 && lmC.g > lmC.b * 1.3 && metalnessFactor < 0.3) w.cls = WEAR_NONE;
    else if (roughnessFactor < 0.16) w.cls = WEAR_GLASS;
    else if (metalnessFactor > 0.5) w.cls = WEAR_METAL;
    else if (w.cls == WEAR_METAL) w.cls = WEAR_AUTO;` : `if (lmGlass > 0.5) w.cls = WEAR_GLASS;
    else if (metalnessFactor > 0.5) w.cls = WEAR_METAL;
    // Vary each block, panel or pane the pattern draws.
    if (((lmPat >= 2 && lmPat <= 6) || lmPat == 10 || lmPat == 11) && lmAA > 0.5) { w.panel.x = -1.0; w.cell = lmId + floor(lmSeed); }`}
  }
  // Grime gathers in occluded corners and where rain splashes at the foot of walls.
  float lmWall = 1.0 - smoothstep(0.4, 0.7, abs(lmWorldN.y));
  float lmFoot = w.above < 0.0 ? 0.0 : lmWall * (1.0 - smoothstep(0.05, 0.9, w.above)) * (1.0 - w.indoor);
  w.corner = max((1.0 - smoothstep(0.4, 0.8, lmAO)) * 0.5, lmFoot * 0.45);
  w.walk = lmUp < -0.3 ? 0.0 : 0.3;
  wearO = wearApply(w, diffuseColor.rgb, roughnessFactor, metalnessFactor);
  normal = normalize(normal + mat3(viewMatrix) * wearO.tilt);
}`;

/** Extensions that draw foliage, water or cut-outs keep their own finish. */
const SKIP = /supertree|lea(f|ves)|foliage|tree|water(?!boat)|cable|lace/i;

/** Add render's wear layer after the kit's own code and render's scan decorator. */
export function attachKitWear(m: THREE.Material, pass: string, ext?: WearExt) {
  if (pass === 'glass' || ext?.wear === false || (ext && ext.wear === undefined && SKIP.test(ext.id))) return;
  if (!wearOn) { waiting.push([m, pass, ext]); return; }
  const k = typeof ext?.wear === 'number' ? ext.wear : 1;
  const body = select(!!ext, k);
  m.userData.wear = 'own';
  extendMaterial(m, {
    id: `wear-lm${wearLite() ? '-l' : ''}${ext ? '-x' + k : ''}`, order: 30, uniforms: { ...wearUniforms },
    apply(sh) {
      const f = sh.fragmentShader;
      if (!canWear(f)) return;
      sh.fragmentShader = inject(inject(inject(f, 'lights_pars_begin', wearChunk()), 'lights_physical_fragment', body, 'before'), 'lights_fragment_end', WEAR_SPEC);
    },
  });
}

export const REAL_PARS = /* glsl */`
uniform vec4 uLmReal;
uniform vec4 uLmGrade;
float lmLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Tame strongly saturated tints and ease the extremes of albedo toward the range real surfaces occupy.
vec3 lmCalibrate(vec3 c, float k) {
  float l = lmLum(c), hi = max(c.r, max(c.g, c.b));
  float s = (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-3);
  vec3 o = max(mix(vec3(l), c, mix(1.0, uLmGrade.x, smoothstep(0.5, 0.9, s))), 0.0) * vec3(1.0 + uLmGrade.y, 1.0, 1.0 - uLmGrade.y);
  float t = l < 0.03 ? mix(l, 0.03, 0.5) : l > 0.75 ? 0.75 + (l - 0.75) * 0.5 : l;
  return mix(c, o * (t / max(l, 1e-3)), k);
}
`;

export const REAL_SURFACE = /* glsl */`
if (uLmReal.y > 0.0 && lmPat != 12) diffuseColor.rgb = lmCalibrate(diffuseColor.rgb, uLmReal.y * lmT(14, lmRow).z * (1.0 - metalnessFactor));
`;

/** Runs before occlusion. Bounce from sunlit facades lifts and neutralises open shade near street level. */
export const REAL_LIT = /* glsl */`
#if defined(SR_LIT) && !defined(SR_NO_INDIRECT) && !defined(SR_LOCAL_ENV)
if (srBound && uLmReal.z > 0.0) {
  float lmDay = (1.0 - uLmNight) * (1.0 - clamp(srIndoorMix, 0.0, 1.0));
  float lmLow = (1.0 - smoothstep(20.0, 90.0, vLmWorld.y)) * lmDay * uLmReal.z * lmT(9, lmRow).w;
  if (lmLow > 0.0) {
    vec3 lmAlb = material.diffuseContribution * RECIPROCAL_PI;
    vec3 lmInd = reflectedLight.indirectDiffuse;
    // Only the outdoor share; authored local light stays as it is.
    vec3 lmOwn = min(srLocalIrradiance * srAO * lmAlb, lmInd);
    lmInd -= lmOwn;
    lmInd = mix(lmInd, lmLum(lmInd / max(lmAlb, vec3(1e-4))) * lmAlb, min(0.35 * lmLow, 1.0));
    // Follow every source of occlusion: lift open surfaces and deepen recesses, so contrast holds.
    float lmOpen = min(lmAO, srAO * srSkyVis);
    lmInd *= mix(1.0, 0.7, (1.0 - smoothstep(0.3, 0.8, lmOpen)) * min(lmLow, 1.0));
    float lmKey = min(srLightIntensity, 2.6) * lmLum(srLightColor);
    float lmSun = lmKey * clamp(srSunDir.y * 2.5, 0.0, 1.0) * 0.25;
    // The fill has a direction of its own, low and turned aside from the sun, so faces in shade keep their form.
    vec2 lmFillH = mat2(0.8, 0.6, -0.6, 0.8) * srSunDir.xz;
    float lmFace = 0.4 + 0.6 * smoothstep(-0.6, 0.8, dot(inverseTransformDirection(normal, viewMatrix), normalize(vec3(lmFillH.x, 0.45, lmFillH.y))));
    // Sunlit faces need a little less of it.
    float lmLit = lmLum(reflectedLight.directDiffuse) / max(lmLum(lmAlb) * lmKey, 1e-4);
    lmFace *= mix(1.0, 0.8, smoothstep(0.2, 0.8, lmLit));
    lmInd += lmSun * lmLow * smoothstep(0.55, 0.95, lmOpen) * lmFace * srSkyVis * srAO * lmAlb;
    reflectedLight.indirectDiffuse = lmInd + lmOwn;
  }
}
#endif
`;
