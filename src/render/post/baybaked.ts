// Baked-look night lighting for Marina Bay: shared settings for the landmark, water and grade layers.
// ?baybaked=<variant> picks a look (0 turns it off); ?baybaked.off=towers,podium,museum,shore,water,grade,sky drops layers.
import { Vector4 } from 'three';
import type { Camera } from 'three';

type C3 = [number, number, number];
export interface BayLook {
  /** Tower windows: share lit, brightness, warmth. */ dens: number; win: number; warmth: number;
  /** End walls and hull. */ wall: number; wallC: C3; hull: number;
  /** Warm bounce rising up the towers. */ bounce: number;
  /** Podium and shore: gain, warmth, spill, compression. */ podium: number; gold: number; spill: number; knee: number; blue: number;
  /** Museum shell. */ shell: number; shellC: C3; shellLow: C3;
  /** Other landmarks around the bay. */ shore: number;
  /** Water: streak length, gain, saturation, ripple. */ streak: number; refl: number; rsat: number; ripple: number;
  /** Grade. */ ev: number; bloom: number; contrast: number; sat: number; glow: number; black: number; vig: number;
  shadowC: C3; highC: C3; skyC: C3; hazeC: C3; sky: number; city: number; shape: number; glass: number; split: number; lift: number;
}

const GOLD: BayLook = {
  dens: 0.3, win: 1.0, warmth: 1, wall: 0.16, wallC: [0.78, 0.74, 1.0], hull: 0.14, bounce: 1,
  podium: 1.1, gold: 0.75, spill: 1, knee: 0.7, blue: 0.8,
  shell: 0.3, shellC: [1.0, 0.72, 0.5], shellLow: [1.0, 0.6, 0.32], shore: 0.8,
  streak: 1, refl: 1.6, rsat: 1.25, ripple: 1,
  ev: 0, bloom: 1.3, contrast: 1.1, sat: 1.12, glow: 0.5, black: 0.012, vig: 0.25,
  shadowC: [0.92, 0.95, 1.12], highC: [1.06, 1.0, 0.92], skyC: [0.045, 0.05, 0.075], hazeC: [0.13, 0.11, 0.12], sky: 0.85, city: 0.6, shape: 1, glass: 1, split: 1, lift: 1,
};

export const BAY_LOOKS: Record<string, BayLook> = {
  gold: { ...GOLD, ...{"dens": 0.22, "win": 1.5, "refl": 0.75, "streak": 1.4, "ripple": 0.4, "rsat": 1.1, "shell": 0.24, "wall": 0.18, "hull": 0.18, "shape": 1.5, "split": 1.3, "glass": 0.7, "shellC": [1.0, 0.8, 0.62], "city": 0.5} as Partial<BayLook> },
  blue: { ...GOLD, ...{"dens": 0.18, "win": 1.5, "wall": 0.13, "wallC": [0.6, 0.66, 1.0], "hull": 0.14, "shell": 0.36, "shellC": [0.16, 0.3, 1.0], "shellLow": [0.4, 0.45, 1.0], "gold": 0.85, "streak": 1.5, "refl": 0.85, "rsat": 1.2, "ripple": 0.4, "contrast": 1.18, "sat": 1.18, "glow": 0.6, "black": 0.02, "skyC": [0.03, 0.035, 0.06], "hazeC": [0.12, 0.09, 0.12], "shape": 1.4, "split": 1.3, "glass": 0.7} as Partial<BayLook> },
  long: { ...GOLD, ...{"dens": 0.26, "win": 1.4, "wall": 0.24, "wallC": [0.95, 0.85, 0.85], "hull": 0.24, "podium": 1.3, "spill": 1.4, "shell": 0.3, "streak": 2.0, "refl": 1.0, "ripple": 0.25, "ev": 0.2, "bloom": 1.5, "glow": 0.8, "contrast": 1.05, "black": 0.005, "skyC": [0.06, 0.07, 0.11], "hazeC": [0.17, 0.14, 0.14], "shape": 1.3, "split": 1.2, "glass": 0.8, "city": 0.8} as Partial<BayLook> },
};

// The skyline carries its own light now, so the amber wash over it is lighter.
BAY_LOOKS.gold = { ...BAY_LOOKS.gold!, city: 0.15, shore: 0.5, sky: 1, skyC: [0.04, 0.046, 0.07], hazeC: [0.14, 0.14, 0.165], glow: 0.8, bloom: 1.3, contrast: 1.13, highC: [1.02, 1.0, 0.98], sat: 1.04 };

const N = 16;
/** Uniform block read by every layer. */
const SLOTS = Array.from({ length: N }, () => new Vector4());
export const bayU = { uBay: { get value() { return SLOTS; }, set value(_v: Vector4[]) {} } };

const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
let look: BayLook | null = null, off = new Set<string>((q.get('baybaked.off') ?? 'water').split(','));
export function setBay(v: string | Partial<BayLook> | null, drop?: string[]) {
  look = v === null || v === '0' ? null : typeof v === 'string' ? BAY_LOOKS[v] ?? GOLD : { ...GOLD, ...v };
  if (drop) off = new Set(drop);
}
setBay(q.get('baybaked') ?? 'gold');

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const L = (n: string) => (off.has(n) ? 0 : 1);

export const bayFrame = { k: 0, ev: 0, bloom: 1, grade: 0, stars: 0 };

/** Called once a frame before the scene is drawn. */
export function updateBay(cam: Camera, hours: number, indoor: number) {
  const e = cam.matrixWorld.elements, x = e[12]!, z = e[14]!;
  const h = hours < 12 ? hours + 24 : hours;
  const night = ss(19.4, 19.9, h) * (1 - ss(29.5, 30.5, h));
  const area = ss(-450, -300, x) * (1 - ss(1300, 1450, x)) * ss(-1150, -1000, z) * (1 - ss(500, 650, z)) * (1 - ss(980, 1080, x) * ss(-250, -150, z));
  const k = look ? night * area : 0, U = SLOTS;
  bayFrame.k = k;
  if (!look || k <= 0) { U[0]!.set(0, 0, 0, 0); U[8]!.w = 0; bayFrame.ev = 0; bayFrame.bloom = 1; bayFrame.grade = 0; bayFrame.stars = 0; return; }
  const B = look, g = k * L('grade') * (1 - indoor);
  bayFrame.ev = B.ev * g; bayFrame.bloom = 1 + (B.bloom - 1) * g; bayFrame.grade = k * (1 - indoor) * Math.max(L('grade'), L('sky'));
  U[0]!.set(k * L('towers'), k * L('podium'), k * L('museum'), k * L('shore'));
  U[1]!.set(B.dens, B.win, B.warmth, B.bounce);
  U[2]!.set(B.wallC[0], B.wallC[1], B.wallC[2], B.wall);
  U[3]!.set(B.podium, B.gold, B.spill, B.knee);
  U[4]!.set(B.shellC[0], B.shellC[1], B.shellC[2], B.shell);
  U[5]!.set(B.shellLow[0], B.shellLow[1], B.shellLow[2], B.hull);
  U[6]!.set(B.shore, B.blue, B.city, B.sky);
  U[7]!.set(B.streak, B.refl, B.rsat, B.ripple);
  U[8]!.set(B.contrast, B.sat, B.glow, k * L('water'));
  U[9]!.set(B.black, B.vig, g, k * L('sky') * (1 - indoor));
  U[10]!.set(...B.shadowC, bayFrame.grade);
  U[11]!.set(...B.highC, 0);
  U[12]!.set(...B.skyC, 0);
  U[13]!.set(...B.hazeC, 0);
  U[14]!.set(B.shape, B.glass, B.split, B.lift);
  bayFrame.stars = k * L('sky');
}

export const BAY_PARS = `uniform vec4 uBay[${N}];\n`;
