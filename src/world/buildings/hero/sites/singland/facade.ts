// Curtain wall, night lighting and crown finish of Singapore Land Tower, read from 2025–2026 photos.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { coatFinish } from '../../skyface/finish';
import { Quads, panel, r2, rngOf, runPane, runs, tune } from '../../skyface/kit';
import type { FloorLight, Glass } from '../../skyface/kit';
import { H } from './kit';
import type { K } from './kit';
import { nightRuns } from './night';

export const BAYS = 24;
/** Spandrel height within a storey. */
const SPAN = 1.1;
const GLASS: Hex = tune('sl.glass', '#5078b0');
const REFL = tune('sl.refl', 1.15);
const GAIN = tune('sl.gain', 2.4);
const GRID = tune('sl.grid', 0.06);
const BLIND = tune('sl.blind', 0.35);
const BAR: Hex = tune('sl.bar', '#8090a8');
const NIGHT: Hex = '#c8d4f0';

export const FINISH = coatFinish('sl', { hue: 0.7, coat: 0.5, see: 1.1, blinds: 0.12, vary: 0.25, bar: '#a8b6c8', width: 0.14, glow: 0.15, glowColor: NIGHT, falloff: 0.75 });
const vision: Glass = { tint: GLASS, reflect: REFL, gain: GAIN, bar: BAR };
const mullion = panel('#a4b2c0', { rough: 0.4, ao: 1.3, glow: GRID, glowColor: NIGHT });
export const louvrePanel = panel('#a8b0b8', { rough: 0.5, ao: 1.3, glow: r2(GRID * 0.6), glowColor: NIGHT });
/** Spandrels match the vision glass by day, so the wall reads as one flush skin. */
const spanPane = (seed: number, n: number, lit = GRID): HeroWindow => ({ room: 'office-open', tint: GLASS, reflect: REFL, lit: r2(lit), kelvin: 6000, seed, depth: 6, crop: [0, 0, 1, 1], bars: [n, 1], frameColor: BAR });

// Stretches that set the layout of glazing runs and blinds, by storey from the top: [from, to, level, kelvin]. `night.ts` lights them.
type Row = [number, number, number, number][];
const NE: Record<number, Row> = {
  2: [[0.17, 0.3, 0.8, 4200], [0.36, 0.46, 0.6, 4200]],
  3: [[0.04, 0.46, 1.1, 5000], [0.5, 0.8, 0.9, 5000]],
  4: [[0.22, 0.6, 0.7, 4000]],
  5: [[0.22, 0.34, 1.0, 5000], [0.6, 0.9, 0.7, 4500]],
  6: [[0.04, 0.4, 0.6, 4500]],
  7: [[0.15, 0.5, 0.6, 3800]],
  10: [[0.13, 0.55, 0.7, 4200], [0.7, 0.95, 0.8, 4500]],
  12: [[0.4, 0.9, 0.9, 5000]],
  14: [[0.02, 0.14, 0.6, 3600], [0.5, 0.75, 0.7, 4200]],
  15: [[0.04, 0.5, 0.7, 4200]],
  18: [[0.3, 0.8, 0.9, 4800]],
  21: [[0.1, 0.4, 0.7, 4000]],
  22: [[0.1, 0.6, 0.9, 4500]],
  26: [[0.5, 0.9, 0.8, 4200]],
  30: [[0.05, 0.6, 0.8, 4500]],
  33: [[0.4, 0.95, 0.9, 4200]],
  37: [[0.1, 0.5, 0.8, 5000]],
};
// The north-west face lights in thirds.
const NW: Record<number, string> = {
  4: '111', 6: '001', 7: '111', 8: '100', 10: '111', 12: '011', 16: '001', 18: '111', 20: '100', 22: '100', 23: '111', 24: '010',
  29: '111', 30: '111', 31: '110', 35: '010', 36: '100', 38: '111', 41: '011',
};
const thirds = (s: string, k: number, lit: number): Row => [...s].flatMap((c, i) => (c === '1' ? [[i / 3 + 0.02, (i + 1) / 3 - 0.03, lit, k] as Row[number]] : []));

function lights(fi: number, down: number): FloorLight[] {
  let row: Row | undefined;
  const r = rngOf('sl', fi, down);
  if (fi === 0) row = NE[down];
  else if (fi === 1) row = NW[down] ? thirds(NW[down], r.pick([4000, 4500, 5000, 5600]), r.range(0.7, 1.05)) : undefined;
  else {
    const src = (down + (fi === 2 ? 11 : 23)) % 42;
    row = fi === 3 ? NE[src] : NW[src] ? thirds(NW[src], r.pick([3800, 4500, 5200]), r.range(0.7, 1)) : undefined;
  }
  if (!row && r.chance(0.3)) { const a = r.range(0, 0.6); row = [[a, a + r.range(0.2, 0.4), 0.6, 4500]]; }
  return (row ?? []).map(([from, to, lit, k]) => ({ from, to, lit, k }));
}

const ALL = H.low + H.high;

/** Shaft glazing for `n` storeys. `off` counts storeys up from the foot. */
export function shaft(k: K, f: HeroFrame, fi: number, y0: number, n: number, off: number, d: number) {
  const m = k.m, w = f.len / BAYS, F = H.floor, near = k.lod === 0;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * F, down = ALL - 1 - (off + i), r = rngOf('slr', fi, down);
    const busy = r.chance(0.6);
    const R = runs(BAYS, lights(fi, down), r, { blind: BLIND, blindP: busy ? 0.4 : 0.1, min: k.lod === 2 ? 12 : 4, max: k.lod === 2 ? 12 : 9, litMax: k.lod === 2 ? 12 : 4, gap: 0.12, vary: 0.4 });
    for (const q of nightRuns(fi, down, R, BAYS)) runPane(m, f, 0, w, y + SPAN, y + F, d, q, vision);
    m.pane(f, 0, y, f.len, y + SPAN, d, spanPane(1000 + fi * 100 + off + i, BAYS));
  }
  if (near) {
    const grid = new Quads();
    for (let i = 0; i < n; i++) for (const y of [y0 + i * F, y0 + i * F + SPAN]) grid.rect(f, 0, y - 0.04, f.len, y + 0.04, d + 0.04);
    grid.flush(m, mullion);
    for (let b = 0; b <= BAYS; b++) m.use(mullion).box(f, b * w - 0.04, y0, d, b * w + 0.04, y0 + n * F, d + 0.14, 13);
  }
}

/** Parapet glazing. */
export function parapetSkin(k: K, f: HeroFrame, a: number, b: number, ya: number, yb: number, d: number, seed: number) {
  if (b <= a) return;
  const m = k.m, w = f.len / BAYS;
  m.pane(f, a * w, ya, b * w, yb, d, spanPane(seed, b - a, GRID * 0.7));
  if (k.lod) return;
  const g = new Quads();
  for (let i = a; i <= b; i++) g.rect(f, i * w - 0.04, ya, i * w + 0.04, yb, d + 0.06);
  g.rect(f, a * w, ya - 0.04, b * w, ya + 0.04, d + 0.06);
  g.flush(m, mullion);
}

// Crown: warm grey woven mesh by day, a soft lavender wash at night that fades upward from the uplights.
const CROWN: Hex = tune('sl.crown', '#a4a6a8');
const CG = tune('sl.cg', 0.55), CC: Hex = '#8488f0';
export const MESH: HeroSurface[] = [1, 0.85, 0.74, 0.66].map((g) => panel(CROWN, { rough: 0.6, metal: 0.2, ao: 1.8, glow: r2(g * CG), glowColor: CC }));
export const MESH_DARK: HeroSurface = panel(tune('sl.lat', '#7c7f84'), { rough: 0.6, ao: 1.8, glow: r2(0.5 * CG), glowColor: CC });
export const FRAME: HeroSurface = panel('#b8b6b6', { rough: 0.5, ao: 1.6, glow: r2(0.6 * CG), glowColor: '#9a9cf4' });
export const RIM: HeroSurface = { mat: 'emissive', tint: '#c9c8cc', glow: 2.2, glowColor: '#b8bcff' };
export const SPARK: HeroSurface = { mat: 'emissive', tint: CROWN, glow: 3, glowColor: '#f0f0ff' };
