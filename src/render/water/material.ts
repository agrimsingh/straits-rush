import { DoubleSide, Matrix4, MeshStandardMaterial, Vector4 } from 'three';
import type { IUniform, Mesh, Texture } from 'three';
import { extendMaterial, inject, QUALITY_TIERS } from '../lighting/shared';
import type { QualityTier } from '../lighting/shared';
import { MAX_CUTS } from './cuts';
import { MAX_HULLS } from './hulls';
import { PROFILES, TIERS, waterKindFromGeo } from './profiles';
import type { WaterKind } from './profiles';
import { MAX_LAYERS, patchWaterShader } from './shader';
import { waveTexture } from './waves';

/** Uniforms shared by every water material. Levels are matched per fragment. */
export const U = {
  uWWaves: { value: null as Texture | null },
  uWRefl: { value: null as Texture | null },
  uWWake: { value: null as Texture | null },
  uWField: { value: null as Texture | null },
  uWReflMat: { value: new Matrix4() },
  uWPrevMat: { value: new Matrix4() },
  uWHist: { value: new Vector4() },
  uWReflInfo: { value: new Vector4() },
  uWWakeRect: { value: new Vector4() },
  uWFieldRect: { value: new Vector4() },
  uWLevels: { value: new Vector4(1, 1, 0, 0) },
  uWSkyA: { value: new Vector4(0.35, 0.5, 0.75, 0) },
  uWSkyB: { value: new Vector4(0.7, 0.78, 0.86, 0) },
  uWLayer: { value: Array.from({ length: MAX_LAYERS }, (_, i) => new Vector4(1, 0, 1 / (12 / (i + 1)), 0.6)) },
  uWScroll: { value: [new Vector4(), new Vector4()] },
  uWGust: { value: new Vector4(0, 0, 0.08, 0) },
  uWHullA: { value: Array.from({ length: MAX_HULLS }, () => new Vector4()) },
  uWHullB: { value: Array.from({ length: MAX_HULLS }, () => new Vector4(1, 1, 0, 0)) },
  uWCutA: { value: Array.from({ length: MAX_CUTS }, () => new Vector4()) },
  uWCutB: { value: Array.from({ length: MAX_CUTS }, () => new Vector4()) },
};

const cache = new Map<string, MeshStandardMaterial>();
export const waterMaterials = new Set<unknown>();
let tier: QualityTier = 'medium';
/** Called the first time a mesh is drawn with a loose water material. */
export const discover: { fn: ((mesh: Mesh, kind: WaterKind, level: number | undefined) => void) | null } = { fn: null };
let seenMeshes = new WeakSet<object>();

export function resetUniforms(): void {
  const t = U.uWWaves.value;
  U.uWRefl.value = U.uWWake.value = U.uWField.value = t;
  U.uWReflInfo.value.x = U.uWWakeRect.value.w = U.uWFieldRect.value.w = 0;
  U.uWLevels.value.z = U.uWLevels.value.w = U.uWHist.value.x = U.uWHist.value.y = 0;
}

export function initTextures(anisotropy: number): void {
  const t = waveTexture();
  t.anisotropy = anisotropy;
  if (U.uWWaves.value !== t) { U.uWWaves.value = t; resetUniforms(); }
}

function applyDefines(m: MeshStandardMaterial): void {
  m.defines = { ...m.defines, STANDARD: '', SR_NO_SURFACE: '', W_LAYERS: TIERS[tier].layers };
  m.needsUpdate = true;
}

export function setMaterialTier(t: QualityTier): void {
  if (!QUALITY_TIERS.includes(t) || t === tier) return;
  tier = t;
  for (const m of cache.values()) applyDefines(m);
}

export const normKind = (k: string): WaterKind => (Object.hasOwn(PROFILES, k) ? (k as WaterKind) : waterKindFromGeo(String(k)));

/** `flow` is a direction; speed comes from the kind. */
export function resolveFlow(kind: WaterKind, flow?: readonly number[]): [number, number] {
  if (!flow) return [0, 0];
  const l = Math.hypot(flow[0] ?? 0, flow[1] ?? 0);
  if (!(l > 1e-6)) return [0, 0];
  const sp = PROFILES[kind].flowSpeed || 0.2;
  return [(flow[0]! / l) * sp, (flow[1]! / l) * sp];
}

/** `sheet` marks the city-wide plane, the only surface that ground openings cut. */
export function waterMaterial(kind: WaterKind, flow: [number, number], loose?: { level?: number }, sheet = false): MeshStandardMaterial {
  const key = `${kind}|${flow[0].toFixed(2)},${flow[1].toFixed(2)}|${loose ? `loose${loose.level ?? ''}` : ''}${sheet ? '|sheet' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (!U.uWWaves.value) initTextures(4);
  const p = PROFILES[kind];
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, side: DoubleSide, flatShading: true });
  m.name = `water-${kind}`;
  m.userData.shared = true;
  m.userData.water = true;
  if (sheet) m.defines = { W_SHEET: '' };
  applyDefines(m);
  const uniforms: Record<string, IUniform> = {
    ...U,
    uWBodyA: { value: new Vector4(...p.scatter, p.roughness) },
    uWBodyB: { value: new Vector4(p.clarity, p.shoreFoam, flow[0], flow[1]) },
  };
  extendMaterial(m, { id: sheet ? 'water-sheet' : 'water', uniforms, apply: (s) => { s.fragmentShader = patchWaterShader(s.fragmentShader, inject); } });
  if (loose) {
    m.onBeforeRender = (_r, _s, _c, _g, o) => {
      if (discover.fn && !seenMeshes.has(o)) { seenMeshes.add(o); discover.fn(o as Mesh, kind, loose.level); }
    };
  }
  cache.set(key, m);
  waterMaterials.add(m);
  return m;
}

export function forgetSeen(): void { seenMeshes = new WeakSet(); }
