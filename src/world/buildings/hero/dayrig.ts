// Per-tower daylight rigs for the Battery Road cluster, fitted to photos from the river. See dayrig-glsl.ts.
import type * as THREE from 'three';
import type { Vec2, Vec3 } from '../core/types';
import { FITTED } from './dayrig-fit';
import { RIG_HEAD, RIG_SIZE } from './dayrig-glsl';

export interface DayRig {
  /** Centre of the shaft in world x, z. */
  at: Vec2;
  /** Tone per bearing, 16 values clockwise from north. 0.5 leaves a face unchanged. */
  tone: number[];
  /** Stops of light across the full tone range, on walls and on glass. */
  wall: number; glass: number;
  /** Stops gained from the foot of the shaft to its top. */
  rise?: number; glassRise?: number;
  wallGain?: Vec3; glassGain?: Vec3; glassSat?: number;
  /** Tint of walls on the darker faces. */
  shade?: Vec3;
  /** Extra exponent on baked occlusion. */
  occl?: number;
  /** Shade under each window head, and its depth in metres. */
  head?: number; headDepth?: number;
  /** Metres above ground where the shaft starts. Below it the podium values apply, with `podShare` of the tone. */
  foot?: number; podWall?: Vec3; podShare?: number;
  /** Photo glazing: 0..1 evening of blinds and open panes toward `evenLevel` of the blind colour, and a reflectance scale. */
  even?: number; evenLevel?: number; refl?: number;
  /** A low annex beside the shaft: beyond the plane `dot(xz, n) > d` and under `top` metres. */
  /** A band of darker glazing between two heights on faces within `spread` (cosine) of bearing `n`. */
  band?: { y0: number; y1: number; n: Vec2; spread: number; gain: number };
  /** Solved light over the two faces seen from the river, between heights `y0` and `y1`. */
  field?: {
    y0: number; y1: number; a: FaceField; b: FaceField;
    /** How sharply each face's field falls off with bearing. */
    sharp?: number; wallSat?: number;
    /** Fall of light from sill to head in each opening, gain on the annex's stone, and the share of the rig that reaches direct light. */
    sill?: number; annexWall?: number; direct?: number;
    /** Edge of the mass mirrored in the glass: height as a share of the span, slope, softness in metres. */
    mirror?: Vec3;
  };
  annex?: { n: Vec2; d: number; top: number; gain: Vec3; /** contrast between folded panels */ fold: number; veilAlpha: number };
}

/** One face's field: the bearing it looks toward, stops on wall and glass, stops gained over the span, and stops lost in the mirrored mass. */
export interface FaceField { at: number; wall: number; glass: number; rise: number; mirror?: number }

const ONE: Vec3 = [1, 1, 1];
const toward = (deg: number): Vec2 => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
const face = (f: FaceField) => [f.wall, f.glass, f.rise, f.mirror ?? 0];

export function packRig(r: DayRig) {
  const out = new Float32Array(RIG_SIZE * 4), a = r.annex, b = r.band, f = r.field;
  out.set([
    1, r.wall, r.glass, r.rise ?? 0,
    ...(r.wallGain ?? ONE), b?.y0 ?? 0,
    ...(r.glassGain ?? ONE), r.glassSat ?? 1,
    ...r.at, r.foot ?? 0, r.glassRise ?? 0,
    ...(r.podWall ?? ONE), r.podShare ?? 0.5,
    r.occl ?? 0, r.headDepth ?? 0.6, a?.veilAlpha ?? 1, b?.y1 ?? 0,
    ...(r.shade ?? ONE), r.head ?? 0,
    ...(a ? [...a.n, a.d, a.top, ...a.gain, a.fold] : [0, 0, 0, 0, 1, 1, 1, 0]),
    r.even ?? 0, r.refl ?? 1, r.evenLevel ?? 0.5, 0,
    ...(b ? [...b.n, b.spread, b.gain] : [0, 0, 0, 0]),
    ...(f ? [
      ...toward(f.a.at), ...toward(f.b.at), ...face(f.a), ...face(f.b),
      f.y0, f.y1, 0, f.wallSat ?? 1,
      f.sill ?? 0, f.annexWall ?? 1, f.direct ?? 0, f.sharp ?? 12,
      ...(f.mirror ?? [0.5, 0, 5]), 0,
    ] : []),
  ]);
  out.set(r.tone, RIG_HEAD * 4);
  return out;
}

// Faces toward the river to the west read lighter than those to the north.
const RIGS: Record<string, DayRig> = {
  'six-battery': {
    at: [-121.4, -280.7],
    tone: [0.009, 0.2, 0.2, 0.391, 0.4, 0.4, 0.5, 0.5, 0.502, 0.8, 0.8, 0.955, 1, 1, 0.001, 0],
    wall: 0.8, glass: 0.9, rise: 0.25, glassRise: 0.4,
    wallGain: [1.05, 1, 0.95], glassGain: [1.1, 1.1, 1.1], glassSat: 0.8, shade: [0.95, 1, 1.06],
    head: 0.3, headDepth: 0.7,
    foot: 17, podWall: [1.05, 1, 0.95],
    even: 0.55, evenLevel: 0.5, refl: 1.2,
    // the faceted screen on the west podium
    annex: { n: [-0.9959, -0.0899], d: 161.618, top: 25, gain: [0.495, 0.55, 0.594], fold: 0.35, veilAlpha: 0.9 },
  },
  maybank: {
    at: [-56.9, -321.6],
    tone: [0.235, 0.4, 0.484, 0.7, 0.601, 0.6, 0.5, 0.5, 0.5, 0.796, 0.8, 0.8, 0.8, 0.208, 0.2, 0.2],
    wall: 0.7, glass: 1, rise: 0.2, glassRise: 0.4, glassSat: 0.85,
    foot: 30, podShare: 0.6,
  },
  boc: {
    at: [-82.9, -302.9],
    tone: [0.106, 0.1, 0.385, 0.4, 0.492, 0.5, 0.5, 0.5, 0.413, 0.4, 0.572, 0.6, 0.851, 0.9, 0.328, 0.2],
    wall: 1, glass: 1, rise: 0.2,
    wallGain: [0.9785, 0.95, 0.9215], glassGain: [0.8, 0.8, 0.8], shade: [0.96, 1, 1.04], occl: 0.4,
  },
};

/** The rig with the jointly solved correction of its tower. */
function fitted(id: string, r: DayRig): DayRig {
  const q = FITTED[id];
  if (!q) return r;
  const { annexGain, ...rest } = q;
  return { ...r, ...rest, annex: r.annex && annexGain ? { ...r.annex, gain: annexGain } : r.annex };
}

const live = new Map<string, THREE.IUniform<Float32Array>>();

/** The rig uniform of one hero, or null when it has none. */
export function dayRig(id: string) {
  const r = RIGS[id];
  if (!r) return null;
  let u = live.get(id);
  if (!u) { u = { value: packRig(fitted(id, r)) }; live.set(id, u); }
  return u;
}
