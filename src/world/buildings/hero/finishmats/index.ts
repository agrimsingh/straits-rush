// Material pass shared by the buildings at the end of skyline-glide. Baker only.
import type { Hex } from '../../core/types';
import type { HeroInstance, HeroMesh, HeroSurface, HeroWindow } from '../api';

/** Overrides while iterating: FMATS='{"key":1}'. */
const TUNE: Record<string, unknown> = typeof process !== 'undefined' && process.env?.FMATS ? JSON.parse(process.env.FMATS) : {};
export const tune = <T>(k: string, v: T): T => (k in TUNE ? (TUNE[k] as T) : v);

const rgb = (h: Hex) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = (c: number[]): Hex => `#${c.map((v) => Math.round(255 * Math.min(1, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}` as Hex;

/** Scales a colour in linear light. */
export const gainHex = (h: Hex, k: number | [number, number, number]): Hex => hex(rgb(h).map((c, i) => toSrgb(toLin(c) * (typeof k === 'number' ? k : k[i]))));
/** Tint that gives a tinted tile of mean value `mean` the average albedo `h`. */
export const tileTint = (h: Hex, mean: number): Hex => gainHex(h, 1 / (mean * 1.9));
export const lum = (h: Hex) => { const [r, g, b] = rgb(h).map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const r2 = (v: number) => Math.round(v * 100) / 100;

export interface Pass {
  surf?: (s: HeroSurface) => HeroSurface;
  win?: (w: HeroWindow) => HeroWindow;
}

/** Rewrites every surface and window of a built mesh, placed modules included. */
export function remat(m: HeroMesh, p: Pass) {
  const S = p.surf ?? ((s: HeroSurface) => s), W = p.win ?? ((w: HeroWindow) => w);
  m.surfs = m.surfs.map(S); m.wins = m.wins.map(W);
  const seen = new Set<HeroMesh>();
  const walk = (I: HeroInstance) => {
    const src = I.mod.mesh;
    if (!seen.has(src)) { seen.add(src); src.instances.forEach(walk); }
    const os = I.opts.surf, ow = I.opts.win;
    if (p.surf) I.opts = { ...I.opts, surf: (s) => S(os ? { ...s, ...((typeof os === 'function' ? os(s) : os) ?? {}) } : s) };
    if (p.win) I.opts = { ...I.opts, win: (w, i) => W(ow ? { ...w, ...((typeof ow === 'function' ? ow(w, i) : ow) ?? {}) } : w) };
  };
  m.instances.forEach(walk);
}

const STONE = new Set(['granite', 'granite-polished', 'limestone', 'marble', 'concrete', 'concrete-board', 'plaster', 'plaster-rough', 'paving', 'tile']);
const SKIP = new Set(['foliage', 'glass-clear', 'fabric', 'soil']);

export interface Wear {
  /** 0..1 world-space ageing (needs `sculpt`). */
  age?: number;
  /** Added to `wear`. */
  wear?: number;
  /** Multiplier on `finish` weathering. */
  weather?: number;
  /** Least scan detail on flat coated surfaces. */
  detail?: number;
}

/** Ages every outdoor opaque surface. Flat 'emissive' coats become painted metal so that they take wear. */
export function weathered(s: HeroSurface, o: Wear): HeroSurface {
  if (SKIP.has(s.mat) || (s.indoor ?? 0) > 0.3 || (s.glow ?? 0) > 0.2 || s.screen || s.shaft || s.wash || s.weather === 0) return s;
  let out: HeroSurface = { ...s };
  if (s.mat === 'emissive') {
    if (s.glow !== 0) return s;
    out = { ...s, mat: 'paint', metal: 0, detail: 0 };
    delete out.glow; delete out.indoor;
  }
  const stone = STONE.has(out.mat);
  if (o.age) out.age = Math.max(s.age ?? 0, r2(o.age * (stone ? 1 : 0.7)));
  if (o.wear) out.wear = r2(Math.min(0.8, (s.wear ?? 0.15) + o.wear));
  if (o.weather) out.weather = r2((s.weather ?? 1) * o.weather);
  if (o.detail && !s.sculpt && (out.detail ?? 1) < o.detail) out.detail = o.detail;
  return out;
}

/** Stable 0..1 value per pane. */
export const paneHash = (w: HeroWindow, k = 0) => { const x = Math.sin((w.seed ?? 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

export interface Glass {
  /** Multiplier on the daylight gain of graded glass. */
  gain?: number;
  /** Pane-to-pane spread of that gain. */
  vary?: number;
  /** Multiplier on `steady`, letting more of the real reflection through. */
  steady?: number;
  /** Added to `reflect`. */
  reflect?: number;
  /** Multiplier on night light. */
  lit?: number;
  /** Share of saturation taken out of the tint. */
  mute?: number;
}
const GROUND = new Set(['lobby', 'shop', 'cafe', 'restaurant', 'kopitiam']);

export function muteHex(h: Hex, k: number): Hex { const c = rgb(h), l = (c[0] + c[1] + c[2]) / 3; return hex(c.map((v) => v + (l - v) * k)); }

/** Re-grades office glazing so neighbouring panes differ slightly. */
export function glazed(w: HeroWindow, o: Glass): HeroWindow {
  if (GROUND.has(w.room)) return w;
  const out: HeroWindow = { ...w };
  if (o.mute && w.tint) out.tint = muteHex(w.tint, o.mute);
  if (o.reflect) out.reflect = r2(Math.min(1, (w.reflect ?? 0.5) + o.reflect));
  if (o.lit && w.lit > 0.1) out.lit = r2(Math.min(1.2, w.lit * o.lit));
  if (o.gain || o.vary || o.steady) {
    const g = w.grade ?? {}, k = 1 + (o.vary ?? 0) * (Math.floor(paneHash(w) * 5) / 2 - 1);
    out.grade = { ...g, gain: r2(Math.min(1.95, (g.gain ?? 1) * (o.gain ?? 1) * k)), ...(g.steady ? { steady: r2(g.steady * (o.steady ?? 1)) } : {}) };
  }
  return out;
}
