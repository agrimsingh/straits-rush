import type { ScanName } from '../pbr/catalog';

export const WEAR_CLASSES = ['stone', 'tile', 'metal', 'glass', 'paint', 'concrete', 'plastic', 'wood'] as const;
export type WearClass = (typeof WEAR_CLASSES)[number];
export type WearPresetName = WearClass | 'auto';

export interface WearPreset {
  /** Lowest roughness the surface keeps; glossier input is eased up toward it. */
  floor: number;
  /** Amplitude of multi-scale roughness variation on a mid-gloss surface; polished ones vary less. */
  breakup: number;
  /** Metres across the broadest breakup feature. */
  scale: number;
  /** Albedo variation that goes with the breakup. */
  tone: number;
  /** Per-panel variation of tone and roughness. */
  panel: number;
  /** Per-panel tilt of the normal. */
  tilt: number;
  walk: number;
  smudge: number;
  scuff: number;
  dust: number;
  grime: number;
  /** Shared scan whose roughness supplies fine detail when scans are bound. */
  scan: ScanName;
}

/** Tuned against close photos of Bayfront MRT, The Shoppes and Singapore street surfaces. */
export const WEAR_PRESETS: Record<WearClass, WearPreset> = {
  stone: { floor: 0.08, breakup: 0.07, scale: 2.0, tone: 0.025, panel: 0.06, tilt: 0.004, walk: 0.8, smudge: 0.2, scuff: 0.3, dust: 0.6, grime: 0.8, scan: 'granite-honed' },
  tile: { floor: 0.09, breakup: 0.06, scale: 1.8, tone: 0.02, panel: 0.05, tilt: 0.006, walk: 0.8, smudge: 0.3, scuff: 0.4, dust: 0.6, grime: 0.8, scan: 'granite-honed' },
  metal: { floor: 0.12, breakup: 0.07, scale: 1.2, tone: 0.03, panel: 0.03, tilt: 0.008, walk: 0.6, smudge: 0.7, scuff: 0.5, dust: 0.7, grime: 0.6, scan: 'aluminium' },
  glass: { floor: 0.05, breakup: 0.02, scale: 1.6, tone: 0, panel: 0.015, tilt: 0.003, walk: 0, smudge: 0.6, scuff: 0.1, dust: 0.4, grime: 0.4, scan: 'glass-clear' },
  paint: { floor: 0.2, breakup: 0.07, scale: 2.0, tone: 0.03, panel: 0.035, tilt: 0.005, walk: 0.7, smudge: 0.3, scuff: 0.7, dust: 0.8, grime: 0.9, scan: 'paint' },
  concrete: { floor: 0.3, breakup: 0.08, scale: 3.2, tone: 0.05, panel: 0.05, tilt: 0.004, walk: 1, smudge: 0, scuff: 0.6, dust: 0.7, grime: 1, scan: 'concrete-floor' },
  plastic: { floor: 0.2, breakup: 0.07, scale: 0.8, tone: 0.02, panel: 0.025, tilt: 0.004, walk: 0.7, smudge: 0.5, scuff: 0.7, dust: 0.8, grime: 0.7, scan: 'paint' },
  wood: { floor: 0.22, breakup: 0.08, scale: 1.4, tone: 0.035, panel: 0.05, tilt: 0.004, walk: 0.9, smudge: 0.25, scuff: 0.6, dust: 0.8, grime: 0.8, scan: 'timber-grain' },
};

const WORDS: [RegExp, WearClass][] = [
  [/glass|glaz|window|spandrel/, 'glass'],
  [/painted|paint|enamel|plaster|render/, 'paint'],
  [/metal|steel|stainless|alumin|chrome|brass|bronze|iron|copper/, 'metal'],
  [/wood|timber|veneer|parquet|oak/, 'wood'],
  [/plastic|vinyl|acrylic|laminate|pvc/, 'plastic'],
  [/tile|ceramic|porcelain|mosaic/, 'tile'],
  [/stone|granite|marble|terrazzo|slate|travertine/, 'stone'],
  [/concrete|cement|precast|kerb|paving|pavement|brick/, 'concrete'],
];

/** Class index for GLSL, or -1. Accepts common material names such as 'granite-polished'. */
export function wearClass(name: string): number {
  const n = name.toLowerCase();
  const i = (WEAR_CLASSES as readonly string[]).indexOf(n);
  if (i >= 0) return i;
  for (const [re, c] of WORDS) if (re.test(n)) return WEAR_CLASSES.indexOf(c);
  return -1;
}
