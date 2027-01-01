/** What hosts hand to the route light field. Free of imports so any team can call it. */
export type V3 = readonly [number, number, number];

export interface FieldSample { x: number; y: number; z: number; heading: number; half: number; left: number; right: number; wallL: boolean; wallR: boolean; s: number; slope: number }
export interface FieldPath { samples: FieldSample[]; spacing: number; closed: boolean }
/** A fitting. `lux` is the irradiance it puts on level ground at `to`; `cone` is the half-angle in radians. */
export interface FieldFixture { p: V3; to: V3; lux: number; range: number; cone: number; color: V3 }
export interface FieldMesh { pos: ArrayLike<number>; idx: ArrayLike<number> }
export interface FieldRoute {
  circuit: boolean;
  garden?: boolean;
  paths: FieldPath[];
  fixtures: FieldFixture[];
  /** Stand-in sources used where no fitting reaches. */
  fill: { p: V3; r: number; k: number }[];
  color: V3;
  barriers: V3[][];
  /** Ground taken by stands and props, used when no geometry is given. */
  blocks: readonly { x: number; z: number; r: number }[];
  posts?: readonly { x: number; y: number; z: number; r: number }[];
  /** Occluding geometry in world space. */
  meshes?: FieldMesh[];
  roofAt?: (x: number, z: number) => number;
  groundAt?: (x: number, z: number) => number;
}

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
/** `?step=0` or `?nightfield=0` turns the field off. */
export const nightFieldOn = q?.get('step') !== '0' && q?.get('nightfield') !== '0';

/** Tracks that render without the field. `?nightfield=1` turns it on for them too. */
export const FIELD_OFF_TRACKS: readonly string[] = ['marina-night', 'chinatown-sprint'];

/**
 * Whether one track gets the field. Decided per built track, since tracks change without a reload.
 * A track left out publishes no route, and with no route every shader path of the field is neutral.
 */
export const fieldOnTrack = (id: string | undefined, query: URLSearchParams | null = q, off: readonly string[] = FIELD_OFF_TRACKS): boolean => {
  const sw = query?.get('nightfield');
  if (query?.get('step') === '0' || sw === '0') return false;
  return sw === '1' || id === undefined || !off.includes(id);
};

export const fieldInput = {
  route: null as FieldRoute | null,
  /** Fittings of stretches that draw their own ground. */
  extra: new Set<FieldFixture[]>(),
  version: 0,
  /** True once the renderer has installed the field. */
  live: false,
  /** Garden lamps offered while the field is off. */
  unlit: new Set<FieldFixture[]>(),
  overlay: null as FieldOverlay | null,
  overlayV: 0,
  /** Told at once when a route is published, so baking can start while the race loads. */
  onRoute: null as (() => void) | null,
};

export function publishRoute(r: FieldRoute): () => void {
  fieldInput.route = r; fieldInput.version++; fieldInput.onRoute?.();
  return () => { if (fieldInput.route === r) { fieldInput.route = null; fieldInput.version++; } };
}

/** Stretches offer their fittings here so karts and people share the light on their ground. */
export function addFieldFixtures(list: FieldFixture[]): () => void {
  fieldInput.extra.add(list); fieldInput.version++;
  return () => { if (fieldInput.extra.delete(list)) fieldInput.version++; };
}

/** Authored light laid over the baked field by a layer that lights the whole route itself. */
export interface FieldOverlay {
  /** World bounds [x0, z0, x1, z1] outside which the field is left alone. */
  bounds: readonly [number, number, number, number];
  /**
   * Edit one covered texel in place: t[o..o+2] rgb at normal incidence, t[o+3] weight,
   * t[o+4..o+6] direction toward the light. (x, y, z) is the ground point.
   */
  texel(x: number, y: number, z: number, t: Float32Array, o: number): void;
  /** Ambient scale under the field on garden and street routes. */
  ambient?: number;
  /** Share of `ambient` over the field's own, 0..1. Read every frame. Default 1. */
  ambientShare?: number;
}
/** Lay authored light over the field. Call `refresh` after the overlay's content changes. */
export function setFieldOverlay(o: FieldOverlay): { refresh(): void; remove(): void } {
  fieldInput.overlay = o; fieldInput.overlayV++;
  return {
    refresh: () => { if (fieldInput.overlay === o) fieldInput.overlayV++; },
    remove: () => { if (fieldInput.overlay === o) { fieldInput.overlay = null; fieldInput.overlayV++; } },
  };
}

/**
 * GLSL factor (0..1) for a surface's own baked lamp light: 0 where the shared field lights it.
 * Valid in lit fragment shaders after `lights_fragment_begin`.
 */
export const FIELD_KEEP = '(1.0 - srFieldW)';
/** Wraps GLSL that only compiles when the field is installed. */
export const fieldGlsl = (code: string, otherwise = '') => (nightFieldOn ? `
#ifdef SR_FIELD_LIT
${code}
${otherwise ? `#else
${otherwise}
` : ''}
#endif
` : otherwise);

/**
 * Prefix for a lit fragment shader that carries its own baked lamp light in `srLocalIrradiance`.
 * Where the field covers, that light gives way to the field, also under SR_NO_DIRECT.
 */
export const FIELD_ADOPT = nightFieldOn ? '#define SR_FIELD_ADOPT\n' : '';
/** The same, only on the floodlit circuit. */
export const FIELD_ADOPT_BAND = nightFieldOn ? '#define SR_FIELD_ADOPT_BAND\n' : '';

interface GardenLamp { x: number; y: number; z: number; c: V3; power: number; range: number; kind: number; aim?: V3; cone?: number }
/** Offer the downward and omni lamps of a garden stretch's own bake. */
export function addGardenLamps(lamps: GardenLamp[], ground: (x: number, z: number) => number): () => void {
  // With the field off they are still listed apart, for layers that relight a route.
  const list: FieldFixture[] = lamps.filter((l) => l.kind !== 2 && l.range > 4).map((l) => {
    const to: V3 = l.aim ?? [l.x, ground(l.x, l.z), l.z], d2 = (to[0] - l.x) ** 2 + (to[1] - l.y) ** 2 + (to[2] - l.z) ** 2;
    return { p: [l.x, l.y, l.z] as V3, to, lux: (0.62 * l.power) / (d2 + 1.5), range: l.range * 1.1, cone: l.kind === 3 ? Math.acos((l.cone ?? 0.8) - 0.18) : 1.6, color: l.c };
  });
  if (nightFieldOn) return addFieldFixtures(list);
  fieldInput.unlit.add(list);
  return () => { fieldInput.unlit.delete(list); };
}

/** Response of the night camera while the field lights the scene: less compression, so lit ground and shade separate. */
export const fieldGrade = {
  weight: 0, circuit: false, garden: false,
  band: { aim: 0.6, strength: 0.8, lo: -0.6, hi: 0.3, fit: 0.2, hold: 0.1, floor: 0.3, toe: 0.15, shoulder: 0.1, sat: 1, cool: 0, glare: 0.8, blue: 0 },
  street: { aim: 0.35, strength: 1.3, lo: -0.5, hi: 0.3, fit: 0.4, hold: 0.5, floor: 0.4, toe: 0.12, shoulder: 0.1, sat: 1, cool: 0.03, glare: 0, blue: 0.3 },
  path: { aim: -0.1, strength: 1, lo: -0.4, hi: 0, fit: 0.4, hold: 0.5, floor: 0.4, toe: 0.12, shoulder: 0.1, sat: 1.08, cool: 0, glare: 0, blue: 1 },
};
const gradeNow = () => (fieldGrade.circuit ? fieldGrade.band : fieldGrade.garden ? fieldGrade.path : fieldGrade.street);
/** Extra bloom and deepening of blue sky for the post stack. */
export const fieldGlare = () => gradeNow().glare * fieldGrade.weight;
export const fieldBlue = () => gradeNow().blue * fieldGrade.weight;
export function gradeField(L: { aim: number; strength: number; lo: number; hi: number; fit: number; hold: number; floor: number; toe: number; shoulder: number; saturation: number; cool: number; warm: number }, night: number): void {
  const g = gradeNow(), w = fieldGrade.weight * night;
  if (w <= 0) return;
  L.aim += g.aim * w; L.lo += g.lo * w; L.hi += g.hi * w; L.strength *= 1 + (g.strength - 1) * w;
  L.fit *= 1 + (g.fit - 1) * w; L.hold *= 1 + (g.hold - 1) * w; L.floor *= 1 + (g.floor - 1) * w;
  L.toe += g.toe * w; L.shoulder += g.shoulder * w;
  L.saturation *= 1 + (g.sat - 1) * w; L.cool += g.cool * w; L.warm -= g.cool * w;
}

