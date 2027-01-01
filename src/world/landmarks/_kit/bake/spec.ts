// Declarations for scanned surfaces and baked lighting. All positions are in the landmark's local frame.
import type { Surface, SurfaceSpec } from '../material';
import type { Lod, Vec3 } from '../pure';
import type { ScanId } from './scans';

/** Fields added to SurfaceSpec. */
export interface ScanFields {
  /** Scanned detail laid over the authored colour and roughness. */
  scan?: ScanId;
  /** Metres per tile. Defaults to the scan's real-world size. */
  scanScale?: number;
  /** Detail strength, default 1. */
  scanStrength?: number;
  /** Strength of the large-scale variation that reads at 100–500 m, default 1. */
  scanMacro?: number;
  /** How this surface takes part in the bake. false excludes it. */
  bake?: BakeSurface | false;
}

export interface BakeSurface {
  /** Multiplier on received baked light, default 1. */
  light?: number;
  /** Share of the surface's own emission kept once the bake is live. Default 0.25 for flood glow, otherwise 1. */
  keep?: number;
  /** Weight of baked occlusion, default 1. */
  ao?: number;
  /** Multiplier on sky visibility at night, to darken unlit mass. Default 1. */
  nightSky?: number;
  /** Texel density multiplier. */
  density?: number;
  /**
   * Take no lightmap space and borrow light and occlusion from the nearest baked surface of the same part.
   * For many small members such as rails, mullions and trim. Works on existing bakes when the surface had `density: 0`.
   */
  inherit?: boolean;
  /** Light this surface casts into the bake, in radiance units. Overrides the automatic estimate from `glow`. */
  emit?: { color: number; intensity: number };
  /** 0..1 opacity for shadow and occlusion rays, default 1. */
  opacity?: number;
}

interface LightBase {
  color?: number;
  /**
   * Irradiance reaching a facing surface at `reach` metres (default: a quarter of `range`).
   * About 1 is a softly lit facade and 3–6 a hot spot near a fitting.
   */
  intensity?: number;
  /** Distance in metres at which `intensity` applies. */
  reach?: number;
  /** Cut-off distance in metres. */
  range?: number;
  /** Source radius in metres for soft shadows. */
  radius?: number;
  /** 0 = physical inverse square, 1 = gentler falloff for long architectural washes. Default 0. */
  soften?: number;
  /** Lifts grazing light, 0..1. */
  wrap?: number;
  shadows?: boolean;
  /** Also register with render as an owner-baked light, so it reaches ground and neighbours. A string picks the render preset. */
  share?: boolean | string;
  /** Only light these surfaces. */
  only?: readonly Surface[];
}
interface Aim {
  /** Direction of the beam, or a point to aim at. */
  dir?: Vec3;
  target?: Vec3;
  /** Half-angle in degrees. */
  cone?: number;
  /** 0 hard edge … 1 fully feathered. */
  feather?: number;
}

export type BakeLight =
  | (LightBase & { type: 'point'; pos: Vec3 })
  | (LightBase & Aim & { type: 'spot'; pos: Vec3 })
  /** Uplight: a spot aimed upward, optionally leaning along `dir`. */
  | (LightBase & Aim & { type: 'uplight'; pos: Vec3 })
  /** Linear strip along a polyline. `intensity` is the irradiance at `reach` from an endless strip. */
  | (LightBase & Aim & { type: 'strip'; points: readonly Vec3[]; spacing?: number })
  /** Rectangle centred on `pos` spanning ±u and ±v, emitting toward cross(u, v) or `dir`. */
  | (LightBase & { type: 'area'; pos: Vec3; u: Vec3; v: Vec3; dir?: Vec3 });

/** Region that receives baked light. Without regions the whole landmark does. */
export interface BakeRegion {
  /** Axis-aligned box, or a predicate on the centre of each connected piece. */
  min?: Vec3;
  max?: Vec3;
  test?: (x: number, y: number, z: number, s: Surface) => boolean;
  density?: number;
}

export interface BakeSpec {
  lights?: readonly BakeLight[] | ((lod: Lod) => readonly BakeLight[]);
  /**
   * Settings for existing surfaces, so adoption needs no edits where they are declared.
   * Use `surfaces(M, { wall: { scan: 'render' } })`.
   */
  surfaces?: readonly (readonly [Surface, ScanFields])[];
  /** Pick scans for every other opaque surface from its pattern and metalness. */
  autoScan?: boolean | ((s: SurfaceSpec) => ScanFields | undefined);
  regions?: readonly BakeRegion[];
  /** Atlas edge in texels per LOD; 0 skips that LOD. Default [2048, 1024, 512]. */
  size?: readonly [number, number, number];
  /** Occlusion rays per texel, default 48. */
  rays?: number;
  /** Reach of self-occlusion in metres. Render supplies larger-scale sky visibility. Default 3. */
  aoRadius?: number;
  /** Lowest sky visibility, default 0.12. */
  aoFloor?: number;
  /** Runtime multipliers. */
  aoStrength?: number;
  lightGain?: number;
  /** 0..1 exposure compensation for baked light: 1 holds its on-screen brightness steady as exposure adapts, neutral at exposure 4. Default 0. */
  exposure?: number;
  /** Let all geometry of this part that got no lightmap space (outside `regions`, or `density: 0`) borrow nearby light. `bake: false` still opts out. */
  inheritUnbaked?: boolean;
  /** Let instanced kit meshes of this part borrow baked light, one sample per instance. */
  inheritInstances?: boolean;
  /** Share of the authored per-vertex AO kept where a bake applies, default 0. */
  vertexAo?: number;
  /** Multiplier on bounced light, default 1. */
  bounce?: number;
  /** Multiplier on light cast by glowing surfaces, default 1. 0 disables it. */
  spill?: number;
  /** Ground plane height for occlusion, or null. Default 0. */
  ground?: number | null;
  /** Upper limit on stored irradiance, default 12. The baker fits the actual range below it. */
  maxLight?: number;
  /** Ignore neighbouring parts as occluders. */
  isolated?: boolean;
  /** Asset folder under landmarks/, default the landmark id. */
  folder?: string;
  /** Adjustments for higher quality tiers. They never change geometry, so the same bake applies. `ultra` inherits `high`. */
  tiers?: { high?: TierBake; ultra?: TierBake };
}

export interface TierBake {
  /** Surface replacements from tierSurfaces(). */
  surfaces?: readonly (readonly [Surface, TierSurface])[];
  lightGain?: number;
  aoStrength?: number;
  /** Atlas edge of a separate, richer LOD0 bake for this tier, made with `bake.mjs <id> --tier high`. Falls back to the base bake. */
  size?: number;
}
export type TierSurface = Omit<SurfaceSpec, 'material' | 'uber'>;

/** Pair named surfaces with per-tier changes: tierSurfaces(M, { wall: { scanStrength: 1.2 } }). */
export function tierSurfaces<T extends Record<string, Surface>>(set: T, o: { [K in keyof T]?: TierSurface }): [Surface, TierSurface][] {
  const out: [Surface, TierSurface][] = [];
  for (const k of Object.keys(o)) { const v = o[k as keyof T], s = set[k]; if (s && v) out.push([s, v]); }
  return out;
}

/** Pair named surfaces with settings: surfaces(M, { wall: { scan: 'render' }, glass: { bake: { light: 0.3 } } }). */
export function surfaces<T extends Record<string, Surface>>(set: T, o: { [K in keyof T]?: ScanFields | ScanId }): [Surface, ScanFields][] {
  const out: [Surface, ScanFields][] = [];
  for (const k of Object.keys(o)) {
    const v = o[k as keyof T], s = set[k];
    if (s && v) out.push([s, typeof v === 'string' ? { scan: v } : v]);
  }
  return out;
}

export const defineBake = (b: BakeSpec): BakeSpec => b;

/** Repeat a fixture along a polyline every `step` metres. */
export function along<T>(points: readonly Vec3[], step: number, make: (p: Vec3, dir: Vec3, i: number) => T): T[] {
  const out: T[] = [];
  let carry = step / 2;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-6) continue;
    const n: Vec3 = [d[0] / l, d[1] / l, d[2] / l];
    for (; carry <= l; carry += step) out.push(make([a[0] + n[0] * carry, a[1] + n[1] * carry, a[2] + n[2] * carry], n, out.length));
    carry -= l;
  }
  return out;
}

/** Default scan for a surface, used by `autoScan`. */
export function guessScan(s: SurfaceSpec): ScanFields | undefined {
  const p = s.pattern ?? 'plain', m = s.metalness ?? 0;
  if (s.material || (s.opacity ?? 1) < 1) return undefined;
  if (s.glow && (s.glow.mode ?? 'emit') === 'emit' && p !== 'windows') return undefined;
  if (p === 'brushed' || m >= 0.6) return p === 'curtain' || p === 'trigrid' ? undefined : { scan: 'metal-brushed' };
  if (m >= 0.15 && (p === 'plain' || p === 'panels')) return { scan: 'metal-painted' };
  switch (p) {
    case 'concrete': return { scan: 'concrete' };
    case 'stone': case 'tiles': return { scan: 'granite' };
    case 'panels': return { scan: 'render' };
    case 'planks': return { scan: 'timber' };
    case 'plain': case 'windows': return (s.roughness ?? 0.7) < 0.3 ? undefined : { scan: 'render' };
    default: return undefined;
  }
}
