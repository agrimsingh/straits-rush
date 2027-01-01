// Tripod long-exposure look for Marina Bay at night.
// `?longexp=<variant>` picks a variant, `?longexp=0` turns it off, and `?longexp=<variant>,-water,-sky` drops layers.

export const LAYERS = ['water', 'mbs', 'artscience', 'city', 'sky', 'grade', 'glow'] as const;
export type Layer = (typeof LAYERS)[number];
type C3 = [number, number, number];

export interface LongExp {
  /** Water: streak reach (tan units), share of sharp mirror, gain, saturation, column contrast, ripple left. */
  reach: number; sharp: number; waterGain: number; waterSat: number; columns: number; ripple: number;
  /** Towers: lit share, room gain, room colour, end-wall gain and colour, SkyPark colour and gain. */
  dens: number; room: number; amber: C3; wall: number; wallC: C3; hullC: C3; hull: number;
  /** Podium gold and roof blue. */
  gold: C3; goldK: number; blue: C3; blueK: number;
  /** ArtScience shell colour and gain. */
  shellC: C3; shell: number;
  /** Other landmarks and buildings: emission gain, fill gain, warmth, saturation. */
  city: number; fill: number; warmth: number; citySat: number;
  /** Sky gain, tint and horizon haze. */
  sky: number; skyC: C3; haze: C3;
  /** Water: dim floor gain, roll-off, falloff toward viewer. Tower: room texture, hull pools. */
  dim: number; roll: number; fade: number; tex: number; pools: number; vary: number;
  /** Extra shaping: water contrast, bridge gain, core strip gain, hull falloff, shell contrast, city contrast, boost. */
  gamma: number; bridge: number; core: number; shape: number; soft: number; lift: number; boost: number; glass: number;
  spread: number; stri: number; near: number; pole: number; x1: number; x2: number;
  /** Round two: CBD-side water mix, its reach scale, gain and ripple; city accent colour; tower pane fineness. */
  cbd: number; cbdReach: number; cbdGain: number; cbdRipple: number; cbdMix: number; accent: number; fine: number; pane: number; cbdWarm: number; wmix: number;
  bloom: number; scatter: number;
  look: Record<string, number>;
}

const BASE: LongExp = {
  reach: 0.08,
  sharp: 0.45,
  waterGain: 0.85,
  waterSat: 1.05,
  columns: 0.7,
  ripple: 0.9,
  spread: 0.002,
  stri: 0.2,
  near: 0.7,
  pole: 0.15,
  x1: 1.2,
  x2: 1,
  gamma: 1.15,
  bridge: 0.45,
  core: 0.1,
  shape: 1,
  soft: 1.8,
  lift: 0,
  boost: 0.8,
  glass: 0.003,
  dim: 0.6,
  roll: 1.8,
  fade: 0.3,
  tex: 0.25,
  pools: 0.8,
  vary: 0.7,
  dens: 0.3,
  room: 1.25,
  amber: [1, 0.6, 0.25],
  wall: 0.36,
  wallC: [0.85, 0.82, 1.1],
  hullC: [0.85, 0.82, 1.05],
  hull: 0.07,
  gold: [1, 0.6, 0.2],
  goldK: 1.15,
  blue: [0.03, 0.14, 1],
  blueK: 0.75,
  shellC: [0.22, 0.38, 1.0],
  shell: 0.7,
  city: 0.95,
  fill: 0.7,
  warmth: 0.25,
  citySat: 1.2,
  sky: 0.95,
  skyC: [0.8, 0.95, 1.45],
  haze: [0.005, 0.005, 0.007],
  bloom: 0.7,
  scatter: -0.06,
  look: {"aim": -4.45, "toe": 0.25, "shoulder": 0.2, "hold": 0.35, "floor": 0.25, "lift": 0.0, "fit": 0.6, "saturation": 1.12, "tame": 1.0, "warm": 1.03, "cool": 0.98, "shade": 0.0},
  cbd: 1,
  cbdReach: 0.75,
  cbdGain: 0.8,
  cbdRipple: 0.06,
  cbdMix: 0.0,
  accent: 0.6,
  cbdWarm: 0.4,
  fine: 0.5,
  pane: 0.42,
  wmix: 0.0,
};

export const VARIANTS: Record<string, LongExp> = {
  tripod: BASE,
  amber: { ...BASE,
    reach: 0.34,
    sharp: 0.05,
    waterGain: 0.9,
    waterSat: 1.4,
    soft: 1.2,
    amber: [1, 0.55, 0.18],
    wall: 0.22,
    wallC: [1.1, 0.85, 0.7],
    hullC: [1, 0.82, 0.75],
    gold: [1, 0.56, 0.16],
    goldK: 1.35,
    shellC: [1.0, 0.84, 0.7],
    shell: 0.6,
    fill: 0.6,
    warmth: 0.4,
    citySat: 1.1,
    skyC: [1, 0.95, 1.05],
    haze: [0.008, 0.0055, 0.004],
    look: {"aim": -4.45, "toe": 0.25, "shoulder": 0.2, "hold": 0.35, "floor": 0.25, "lift": 0.0, "fit": 0.6, "saturation": 1.12, "tame": 1.0, "warm": 1.05, "cool": 0.96, "shade": 0.0},
  },
  crisp: { ...BASE,
    reach: 0.3,
    sharp: 0.1,
    soft: 1.6,
    wall: 0.3,
    goldK: 1.25,
    shellC: [0.2, 0.36, 1.0],
    warmth: 0.35,
    citySat: 1.15,
    skyC: [0.85, 0.95, 1.3],
    haze: [0.006, 0.005, 0.005],
    cbdReach: 0.55,
    cbdGain: 0.7,
    cbdRipple: 0.12,
    cbdMix: 0.35,
  },
};

export function parseLongExp(q: string | null): { look: LongExp; on: Set<Layer> } | null {
  if (q === '0' || q === 'off') return null;
  const parts = (q ?? 'tripod,-mbs,-artscience,-city,-sky,-grade,-glow').split(',').filter(Boolean);
  const name = parts.find((p) => !p.startsWith('-')) ?? 'silk';
  const look = VARIANTS[name] ?? BASE;
  return { look, on: new Set(LAYERS.filter((l) => !parts.includes(`-${l}`))) };
}

const picked = typeof window !== 'undefined' && typeof location !== 'undefined' ? parseLongExp(new URLSearchParams(location.search).get('longexp')) : null;
export const LX: LongExp = { ...(picked?.look ?? BASE) };
export const lxAny = !!picked;
export const lxOn = (l: Layer): boolean => !!picked && picked.on.has(l);

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Full strength from 20:00 until dawn, inside the bay. The south-east corner (Gardens by the Bay) is left out. */
export function longExpWeight(hours: number, x: number, z: number): number {
  const t = hours < 12 ? 1 - sm(5.5, 6.5, hours) : sm(19.6, 20, hours);
  if (t <= 0) return 0;
  const edge = Math.min(x + 300, 1300 - x, z + 1000, 500 - z);
  const gardens = Math.min(x - 1000, z + 60);
  return t * sm(-150, 0, edge) * (1 - sm(-120, 0, gardens));
}

export const lx = { weight: 0, cbd: 0 };
export const lxW = (l: Layer): number => (lxOn(l) ? lx.weight : 0);

export const f = (n: number) => n.toFixed(4);
export const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;

// Every numeric control lives in one shared uniform array, so variants share compiled shaders.
const SCALARS = (Object.keys(BASE) as (keyof LongExp)[]).filter((k) => typeof BASE[k] === 'number');
const COLORS = (Object.keys(BASE) as (keyof LongExp)[]).filter((k) => Array.isArray(BASE[k]));
const NS = Math.ceil(SCALARS.length / 4), NU = NS + COLORS.length;
export const lxParams = { value: new Float32Array(NU * 4) };
export const LX_DECL = `\n#ifndef LX_DECL\n#define LX_DECL\nuniform vec4 uLxP[${NU}];\n#endif\n`;
export const u = (k: keyof LongExp): string => {
  const i = SCALARS.indexOf(k);
  if (i >= 0) return `uLxP[${i >> 2}].${'xyzw'[i & 3]}`;
  return `uLxP[${NS + COLORS.indexOf(k)}].xyz`;
};
export function packLongExp(): void {
  SCALARS.forEach((k, i) => { lxParams.value[i] = LX[k] as number; });
  COLORS.forEach((k, i) => { lxParams.value.set(LX[k] as C3, (NS + i) * 4); });
}
packLongExp();
