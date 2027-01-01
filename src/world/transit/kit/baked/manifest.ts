/** Everything that distinguishes one baked hall from another. Written by `tools/blender/pack.py`. */
import type { IndoorLook } from '../../../../render/lighting/indoor';
import type { WearZone } from '../../../../render/materials/wear';
import type { V3 } from '../mesh';

/** [x0, y0, z0, x1, y1, z1] in the station frame. */
export type Box = [number, number, number, number, number, number];

export const BAKED_VERSION = 4;
export const BAKED_ROOT = '/__cursor/assets/transit/';

export interface ProbeSite { at: V3; /** Region this probe serves. */ zone: Box }

/** Trims applied to the bake at runtime. */
export interface BakedTune {
  light: number; contrast: number; emission: number;
  /** Lift on downward and upright faces. */ ceilingLift: number; wallLift: number;
  reflection: number; metal: number; ceiling: number;
  /** Floor mirror: strength, strength and length of lamp streaks, extra blur, extra strength at steep angles,
   *  and the share of the broad reflection kept apart from the streaks. */
  gloss: number; streaks: number; streakLength: number; glossBlur: number; steepGloss: number; sheen: number;
  /** How much colour metal ceilings pick up from below. */ ceilingHue: number;
}
export const DEFAULT_TUNE: BakedTune = {
  light: 0.9, contrast: 1.05, emission: 1, ceilingLift: 1, wallLift: 1, reflection: 1.6, metal: 0.6, ceiling: 0.75,
  gloss: 2.3, streaks: 2.4, streakLength: 1.2, glossBlur: 0.6, steepGloss: 1.0, sheen: 0.5, ceilingHue: 1.3,
};

/** A band of foot traffic that burnishes the floor. */
export interface Traffic {
  /** Axis the band runs along. */ along: 'x' | 'z';
  /** Centre across the band. */ at: number;
  /** Half width of the core and of the whole band. */ core: number; reach: number;
  /** Centre along the band and its core and outer half length; endless when absent. */ span?: [number, number, number];
  /** Sideways wander in metres. */ wander?: number;
  strength?: number;
}

export interface BakedManifest {
  version: number;
  /** Files beside the manifest. `surfaces` may point into a sibling folder, so halls of one station share it. */
  model: string; lightmap: string; surfaces: string;
  /** Irradiance stored as 1.0 in the lightmap. */ range: number;
  triangles: number;
  /** Per chunk mesh: fingerprint of the geometry this hall supersedes. */ splits: Record<string, string>;
  /** Chunk whose visibility the hall follows. */ chunk: string;
  /** Volumes reflections are traced through. */ boxes: Box[];
  probes: ProbeSite[];
  /** Floor heights, for wear. */ floors: number[];
  tune?: Partial<BakedTune>;
  traffic?: Traffic[];
  /** Height of the light band seen behind frit glazing, and the height above which frit on clear glazing thins. */
  glazing?: { band?: number; rail?: number };
  /** Dims metal below a height: [from y, to y, factor below]. */ dimBelow?: [number, number, number];
  /** Camera and grading while inside `box`. */ space?: { box: Box; look: Partial<IndoorLook> };
  /** Lamps that light people and moving parts: [x, y, z, strength]. */ fixtures?: [number, number, number, number][];
  wear?: WearZone[];
  /** Escalator flights lit by this hall, with the light sampled along each from its lower end. */
  steps?: { x: number; y: number; z: number; z1: number; light: number[] }[];
}

const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(v));
const file = (s: unknown) => typeof s === 'string' && /^(\.\.\/)?\w[\w-]*(\/\w[\w-]*)*\.\w+$/.test(s);

/** Whether a manifest is well formed and fits the geometry it replaces. Changes elsewhere in the station do not matter. */
export function fits(man: BakedManifest | null, splits: Map<string, { hash: string }>): man is BakedManifest {
  if (!man || man.version !== BAKED_VERSION || !man.splits || !Number.isFinite(man.range) || typeof man.chunk !== 'string') return false;
  if (![man.model, man.lightmap, man.surfaces].every(file)) return false;
  if (!Array.isArray(man.boxes) || !man.boxes.length || !man.boxes.every((b) => nums(b, 6))) return false;
  if (!Array.isArray(man.probes) || !man.probes.length || !man.probes.every((p) => nums(p.at, 3) && nums(p.zone, 6))) return false;
  if (!Array.isArray(man.floors)) return false;
  return Object.keys(man.splits).length === splits.size && [...splits].every(([k, s]) => man.splits[k] === s.hash);
}

/** Resolves a file named in the manifest at `manifest`. */
export function besideManifest(manifest: string, name: string) {
  const parts = manifest.split('/').slice(0, -1);
  for (const s of name.split('/')) if (s === '..') parts.pop(); else parts.push(s);
  return BAKED_ROOT + parts.join('/');
}
