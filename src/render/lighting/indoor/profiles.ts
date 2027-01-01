/**
 * Camera and lighting profiles per kind of interior, fitted to photographs of Bayfront and
 * Raffles Place MRT, The Shoppes at Marina Bay Sands, Maxwell Food Centre, the Flower Dome
 * and National Gallery Singapore.
 * Pure data and maths; safe to import from Node.
 */

export type IndoorKind = 'station' | 'mall' | 'hawker' | 'conservatory' | 'museum' | 'generic';
export const INDOOR_KINDS: readonly IndoorKind[] = ['station', 'mall', 'hawker', 'conservatory', 'museum', 'generic'];

export interface IndoorLook {
  /** Metered luminance the camera aims for, in exposed scene-linear units (0.18 is mid grey). */
  key: number;
  /** 0..1 share of the metered error that is corrected. Below 1, `indoorExposure` still moves the result. */
  adapt: number;
  /** Limits of the total adaptation in stops, including what the host exposure already applied. */
  range: [number, number];
  /** Fixed compensation in stops. */
  bias: number;
  /** Target spread in stops below and above the metered mean (about one standard deviation). */
  spread: [number, number];
  /** Allowed range of the log tone slope below the mean. */
  shadows: [number, number];
  /** Allowed range of the log tone slope above the mean. */
  highlights: [number, number];
  /** Extra stops on the brightest tones; negative holds them back. */
  lift: number;
  /** Local contrast against the surrounding region, as phone cameras apply. */
  clarity: number;
  /** Extra stops given to bright emitters, so fittings and light boxes read as light sources. */
  glow: number;
  /** Stops added to open sky seen through glazing, as when a camera exposes for the room. */
  sky: number;
  /** Residual cast left after white balance, as CIELAB (a, b) of neutral mid-tones. */
  white: [number, number];
  /** 0..1 strength of automatic white balance. */
  balance: number;
  /** Largest white balance correction in stops per channel. */
  balanceLimit: number;
  /** Chroma multiplier. */
  saturation: number;
  /** 0..1 extra restraint on strongly saturated colours. */
  tame: number;
  /** Strength of added contact shading. Unused while the host's GI supplies its own. */
  contact: number;
  /** 0..1 share of contact shading and bounce on surfaces that write no AO mask. */
  unmasked: number;
  /** Strength of redistributed light: brighter near sources, dimmer away from them. */
  falloff: number;
  /** Strength of coloured bounce from nearby surfaces. Scales the host's GI bounce, where 0.4 is unchanged. */
  bounce: number;
  /** Stops removed from downward-facing surfaces such as ceilings, which only receive bounce. */
  ceiling: number;
  /** Reach of bounce light in metres. */
  reach: number;
}

export interface IndoorProfile extends IndoorLook {
  /** Overrides blended in with `env.night`. */
  night?: Partial<IndoorLook>;
}

const GENERIC: IndoorLook = {
  key: 0.14, adapt: 0.6, range: [-1.2, 1.2], bias: 0,
  spread: [1.1, 1.0], shadows: [1.0, 1.1], highlights: [1.0, 1.15], lift: 0.2, clarity: 0.1, glow: 0.3, sky: 0,
  white: [0, 1.5], balance: 0.5, balanceLimit: 0.25,
  saturation: 1, tame: 0.15,
  contact: 0.3, unmasked: 0.2, falloff: 0.1, bounce: 0.3, ceiling: 0.15, reach: 5,
};

export const INDOOR_PROFILES: Record<IndoorKind, IndoorProfile> = {
  station: {
    key: 0.13, adapt: 0.8, range: [-2, 1], bias: 0,
    spread: [1.25, 1.1], shadows: [0.85, 1.1], highlights: [1, 1.25], lift: 0.3, clarity: 0.15, glow: 0.6, sky: 0,
    white: [0.6, 2.8], balance: 0.9, balanceLimit: 0.3,
    saturation: 1.1, tame: 0.05,
    contact: 0.5, unmasked: 0.35, falloff: 0.25, bounce: 0.5, ceiling: 0.3, reach: 6,
  },
  mall: {
    key: 0.18, adapt: 0.8, range: [-1.2, 1.4], bias: 0,
    spread: [1.3, 1.15], shadows: [1.1, 1.45], highlights: [1.05, 1.25], lift: 0.9, clarity: 0.25, glow: 0, sky: 0.5,
    white: [-1.5, -1], balance: 0.8, balanceLimit: 0.3,
    saturation: 0.98, tame: 0.35,
    contact: 0.4, unmasked: 0.3, falloff: 0.15, bounce: 0.5, ceiling: 0.2, reach: 8,
    night: {
      key: 0.13, range: [-1, 2.2], shadows: [1.05, 1.2], highlights: [0.95, 1.05], lift: 0.6, clarity: 0.15, sky: 0,
      white: [1.5, 9], balance: 0.5, saturation: 1.05, tame: 0.15,
    },
  },
  hawker: {
    key: 0.125, adapt: 0.7, range: [-1, 1.8], bias: 0,
    spread: [1, 0.8], shadows: [1.25, 1.5], highlights: [1, 1.4], lift: 0.65, clarity: 0.15, glow: 1.5, sky: 0,
    white: [0.5, 2.3], balance: 0.7, balanceLimit: 0.25,
    saturation: 1.05, tame: 0.05,
    contact: 0.2, unmasked: 0.3, falloff: 0.15, bounce: 0.4, ceiling: 0.1, reach: 5,
    night: { key: 0.11, shadows: [1, 1.2], highlights: [1, 1.15], lift: 0.5 },
  },
  conservatory: {
    key: 0.1, adapt: 0.8, range: [-1, 1.6], bias: 0,
    spread: [1.1, 1.15], shadows: [0.85, 1.25], highlights: [1.15, 1.7], lift: 1.3, clarity: 0.3, glow: 0, sky: 1.3,
    white: [-0.6, 3], balance: 0.7, balanceLimit: 0.25,
    saturation: 1, tame: 0.25,
    contact: 0.6, unmasked: 0.8, falloff: 0.1, bounce: 0.3, ceiling: 0.1, reach: 10,
    night: { key: 0.08, range: [-1, 1], shadows: [0.8, 1], highlights: [1.3, 1.6], lift: 1.5, sky: 0, white: [0, 0], saturation: 0.85, contact: 0.3 },
  },
  museum: {
    key: 0.145, adapt: 0.85, range: [-1.2, 1.4], bias: 0,
    spread: [1.25, 0.9], shadows: [1.05, 1.45], highlights: [0.9, 1.6], lift: 0.4, clarity: 0.1, glow: 0.3, sky: 0,
    white: [1.8, 3], balance: 0.7, balanceLimit: 0.3,
    saturation: 1.15, tame: 0.2,
    contact: 0.3, unmasked: 0.3, falloff: 0.15, bounce: 0.4, ceiling: 0.2, reach: 6,
  },
  generic: { ...GENERIC },
};

/**
 * Adjustments for individual stations and venues, keyed by their id, where photos of that
 * exact place differ from the profile for its kind.
 */
export const INDOOR_PLACES: Record<string, Partial<IndoorLook>> = {
  // Cool grey granite under darker metal ceilings.
  bayfront: {
    key: 0.105, shadows: [0.85, 1.15], highlights: [1.1, 1.4], lift: 0.55, glow: 1.1,
    white: [0.5, 2.1], saturation: 1.2, ceiling: 0.6,
  },
  // Brighter, softer light under cream ceilings, with red granite floors.
  'raffles-place': {
    key: 0.15, shadows: [0.75, 0.95], highlights: [1, 1.1], lift: -0.6, clarity: 0.25, glow: 0,
    white: [0, 1.8], balance: 0.95, balanceLimit: 0.35, saturation: 1.35, tame: 0,
    contact: 0.3, falloff: 0.15, bounce: 0.4, ceiling: 0,
  },
};

const ALIASES: Record<string, IndoorKind> = {
  mrt: 'station', transit: 'station', train: 'station', concourse: 'station',
  shopping: 'mall', arcade: 'mall', atrium: 'mall',
  'food-court': 'hawker', foodcourt: 'hawker', market: 'hawker', canteen: 'hawker',
  gallery: 'museum', exhibition: 'museum',
  greenhouse: 'conservatory', glasshouse: 'conservatory', dome: 'conservatory',
};

/** Maps a venue kind string onto a profile. Unknown kinds get the restrained generic profile. */
export function indoorKind(kind: string | null | undefined): IndoorKind {
  const k = (kind ?? '').toLowerCase();
  return (INDOOR_KINDS as readonly string[]).includes(k) ? (k as IndoorKind) : ALIASES[k] ?? 'generic';
}

const SCALARS = ['key', 'adapt', 'bias', 'lift', 'clarity', 'glow', 'sky', 'balance', 'balanceLimit', 'saturation', 'tame', 'contact', 'unmasked', 'falloff', 'bounce', 'ceiling', 'reach'] as const;
const PAIRS = ['range', 'spread', 'shadows', 'highlights', 'white'] as const;

export function cloneLook(l: IndoorLook): IndoorLook {
  const o = { ...l } as IndoorLook & { night?: unknown };
  delete o.night;
  for (const k of PAIRS) o[k] = [l[k][0], l[k][1]];
  return o;
}

/** Moves `out` toward `to` by t. */
export function mixLook(out: IndoorLook, to: Partial<IndoorLook>, t: number): IndoorLook {
  if (t <= 0) return out;
  for (const k of SCALARS) { const v = to[k]; if (typeof v === 'number' && Number.isFinite(v)) out[k] += (v - out[k]) * t; }
  for (const k of PAIRS) { const v = to[k]; if (v) { out[k][0] += (v[0] - out[k][0]) * t; out[k][1] += (v[1] - out[k][1]) * t; } }
  return out;
}

export function resolveLook(kind: IndoorKind, night = 0, over?: Partial<IndoorLook>, place?: string): IndoorLook {
  const p = INDOOR_PROFILES[kind] ?? INDOOR_PROFILES.generic;
  const l = cloneLook(p);
  if (p.night) mixLook(l, p.night, Math.min(1, Math.max(0, night)));
  const here = place && Object.hasOwn(INDOOR_PLACES, place) ? INDOOR_PLACES[place] : undefined;
  if (here) mixLook(l, here, 1);
  if (over) mixLook(l, over, 1);
  return l;
}

/**
 * Converts a CIELAB cast at mid grey into log2 channel ratios (R/G, B/G) of linear RGB.
 * Small-signal fit around L* = 50.
 */
export function castToLogChroma(a: number, b: number): [number, number] {
  const fy = (50 + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const X = fx ** 3 * 0.95047, Y = fy ** 3, Z = fz ** 3 * 1.08883;
  const r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, bl = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  return [Math.log2(Math.max(r, 1e-4) / g), Math.log2(Math.max(bl, 1e-4) / g)];
}

/**
 * Absorbs a sudden step in base exposure when enclosure switches at a doorway, then lets it
 * through gradually. Returns the stops to add on top.
 */
export class ExposureStep {
  hold = 0;
  private last = NaN;
  private enc = 0;
  update(base: number, enc: number, dt: number, snap: boolean, seconds: number): number {
    const now = Math.log2(base);
    if (snap || seconds <= 0 || !Number.isFinite(this.last)) this.hold = 0;
    else {
      if (Math.abs(enc - this.enc) > 0.05) this.hold = Math.min(3, Math.max(-3, this.hold - (now - this.last)));
      this.hold *= Math.exp((-2.3 * dt) / seconds);
      if (Math.abs(this.hold) < 0.004) this.hold = 0;
    }
    this.last = now; this.enc = enc;
    return this.hold;
  }
}

/** Eases a transition weight toward its target. Reaches 90% in about `seconds`. */
export function easeWeight(cur: number, target: number, dt: number, seconds: number): number {
  if (seconds <= 0) return target;
  const next = cur + (target - cur) * (1 - Math.exp((-2.3 * dt) / seconds));
  return Math.abs(target - next) < 0.004 ? target : next;
}
