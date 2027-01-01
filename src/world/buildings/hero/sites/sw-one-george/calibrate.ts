// Daylight calibration of One George Street. Each facade carries the colour measured on it in the game and in
// street photographs. The pass turns that pair into a correction and applies it to the built mesh.
import { clamp, hexToRgb, lerp, rgbToHex } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroBuilding, HeroFace, HeroInstance, HeroMesh, HeroModule, HeroSurface, HeroWindow } from '../../api';
import { resolveFinish } from '../../reflections';
import type { HeroFinish, HeroGlassFinish } from '../../reflections';
import type { Relight, RelightDay } from '../../relight/api';

/** Colour of one facade as rendered and as photographed. */
export interface Measure {
  seen: Hex;
  real: Hex;
  /** 0..1 share of the hue difference taken up. */
  hue?: number;
  /** Exponent on the brightness correction. Sunlit pale walls sit on the shoulder of the tone curve and need more than 1. */
  response?: number;
  /** Limits of the brightness correction in linear light. */
  range?: [number, number];
}

export interface Facade extends Partial<Measure> {
  /** Direct multiplier on brightness, used when there is no measurement. */
  gain?: number;
  /** Per-channel multiplier in linear light. */
  cast?: [number, number, number];
  /** Exponent on albedo around mid grey: below 1 narrows the spread between pale walls and dark trim. */
  contrast?: number;
  /** Multiplier on saturation. */
  sat?: number;
  /** Multipliers on bounce, fill and occlusion. */
  bounce?: number;
  ao?: number;
  /** Added weathering. */
  age?: number;
  wear?: number;
  /** Multiplier on daylight inside modelled rooms. */
  indoor?: number;
  /** Multipliers on glass brightness, reflectivity and see-through. */
  glass?: number;
  reflect?: number;
  see?: number;
  /** Glass tint to pull toward, and how far. */
  glassTint?: [Hex, number];
  /** Corrections for particular authored tints. */
  swap?: Record<string, Hex>;
  /** Where this facade applies; `h` is metres above ground. The first match wins. */
  when?: (h: number, n: Vec3, p: Vec3) => boolean;
  /** Limits this facade to particular surfaces, given the surface and its atlas tile. */
  of?: (s: HeroSurface, tile?: string) => boolean;
}

/** Correction carried inside a colour tile, which ignores the surface tint. */
export interface TileGrade extends Facade {
  /** Brightness multiplier at the foot of the tile, easing to 1 at `foot[1]` of its height. */
  foot?: [number, number];
  /** 0..1 share of the hue correction spared on warm lamp light in the tile. */
  lamps?: number;
}

export interface Calibration {
  facades: Facade[];
  /** Atlas tiles drawn in their own colours. */
  art?: string[];
  /** Colour tiles graded offline from these measurements. The mesh pass leaves them alone. */
  tiles?: Record<string, TileGrade>;
  /** Surfaces left as authored. */
  keep?: (s: HeroSurface) => boolean;
  finish?: { glass?: HeroGlassFinish; weather?: number; clear?: number; mullions?: Hex };
  relight?: Relight;
}

type C3 = [number, number, number];
const toLin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const lin = (h: Hex) => hexToRgb(h).map(toLin) as C3;
const hex = (c: number[]): Hex => rgbToHex(toSrgb(clamp(c[0], 0, 1)), toSrgb(clamp(c[1], 0, 1)), toSrgb(clamp(c[2], 0, 1)));
const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const r2 = (v: number) => Math.round(v * 50) / 50;
const part = (k = 1) => k;

const KEEP = new Set(['emissive', 'glass-clear', 'foliage', 'soil']);
const GROUND = new Set(['lobby', 'shop', 'cafe', 'restaurant', 'kopitiam']);

/** Per-channel correction that moves the rendered colour toward the photographed one. */
function correction(f: Facade): C3 {
  let k: C3 = [1, 1, 1];
  if (f.seen && f.real) {
    const a = lin(f.seen), b = lin(f.real), [lo, hi] = f.range ?? [0.4, 1.6];
    const g = lum(b) / Math.max(lum(a), 1e-3), gc = clamp(g ** (f.response ?? 1), lo, hi);
    k = a.map((v, i) => gc * lerp(1, clamp(b[i] / Math.max(v, 1e-3) / g, 0.7, 1.4), f.hue ?? 0.6)) as C3;
  }
  return k.map((v, i) => part(v * (f.gain ?? 1) * (f.cast?.[i] ?? 1))) as C3;
}

const spared = new WeakSet<object>();
/** Runs part of a build and leaves everything it emits as authored. */
export function spare(m: HeroMesh, build: () => void) {
  const n = m.faces.length; build();
  for (let i = n; i < m.faces.length; i++) spared.add(m.faces[i]);
}
const sparedSurf = new WeakSet<HeroSurface>(), sparedWin = new WeakSet<HeroWindow>();

const tileOf = (s: HeroSurface) => (typeof s.sculpt === 'string' ? s.sculpt : s.sculpt?.tile);

function remapSurf(s: HeroSurface, f: Facade, k: C3, art: Set<string>): HeroSurface {
  if ((KEEP.has(s.mat) && !(f.of && s.mat === 'foliage')) || s.contact || s.shaft) return s;
  const o: HeroSurface = { ...s }, g = lum(k);
  const tile = tileOf(s), isArt = !!tile && art.has(tile);
  if (s.tint) {
    const swapped = f.swap?.[s.tint.toLowerCase()];
    let c = lin(swapped ?? s.tint);
    if (!swapped) c = c.map((v, i) => v * k[i]) as C3;
    const l = lum(c);
    if (f.contrast !== undefined && l > 1e-4) { const l2 = 0.25 * (l / 0.25) ** part(f.contrast); c = c.map((v) => (v * l2) / l) as C3; }
    if (f.sat !== undefined) { const m = lum(c), q = part(f.sat); c = c.map((v) => m + (v - m) * q) as C3; }
    o.tint = hex(c);
    if (s.glow && !s.glowColor) o.glowColor = s.tint;
  }
  if (s.indoor) {
    if (f.indoor !== undefined) {
      const q = part(f.indoor);
      o.indoor = Math.max(0.02, r2(Math.min(1, s.indoor * q)));
      if (s.glow) o.glow = r2(s.glow * q);
    }
  }
  const b = part(f.bounce) * (isArt ? g : 1);
  if (s.bounce) o.bounce = Math.max(0.02, r2(s.bounce * b));
  if (s.fill) o.fill = r2(s.fill * b);
  // colour tiles ignore the tint, so occlusion carries their correction
  const ao = part(f.ao) * (isArt && g < 1 ? clamp(1 - (1 - g) * 1.6, 0.2, 1) : 1);
  if (Math.abs(ao - 1) > 0.01) o.ao = r2(clamp((s.ao ?? 1) * ao, 0.1, 1));
  if (!isArt && !s.indoor) {
    if (f.age && (s.age !== undefined || s.mat === 'plaster' || s.mat === 'concrete' || s.mat === 'limestone')) o.age = r2(clamp((s.age ?? 0) + f.age, 0, 1));
    if (f.wear && !tile) o.wear = r2(clamp((s.wear ?? 0.15) + f.wear, 0, 1));
  }
  return o;
}

function remapWin(w: HeroWindow, f: Facade, k: C3, graded: boolean, finished: boolean): HeroWindow {
  const o: HeroWindow = { ...w };
  const ground = GROUND.has(w.room);
  if (w.frameColor) o.frameColor = hex(lin(w.frameColor).map((v, i) => v * k[i]));
  if (f.glassTint && w.tint && !ground) { const a = lin(w.tint), b = lin(f.glassTint[0]), t = f.glassTint[1]; o.tint = hex(a.map((v, i) => lerp(v, b[i], t))); }
  if (f.glass !== undefined) {
    const q = part(f.glass);
    if (graded) o.grade = { ...w.grade, gain: Math.round(clamp((w.grade?.gain ?? 1) * q, 0.1, 1.95) * 32) / 32 };
    else o.reflect = r2(clamp((w.reflect ?? (ground ? 0.15 : 0.5)) * q, 0.05, 1));
  }
  if (f.reflect !== undefined) o.reflect = r2(clamp((o.reflect ?? (ground ? 0.15 : 0.5)) * part(f.reflect), 0.05, 1));
  if (f.see !== undefined && finished) o.see = r2(clamp((w.see ?? 1) * part(f.see), 0, 4));
  return o;
}

function centre(m: HeroMesh, f: HeroFace): { p: Vec3; n: Vec3 } {
  const p: Vec3 = [0, 0, 0], step = Math.max(1, Math.floor(f.count / 48)); let c = 0;
  for (let i = 0; i < f.count; i += step) { const v = m.idx[f.start + i] * 3; p[0] += m.pos[v]; p[1] += m.pos[v + 1]; p[2] += m.pos[v + 2]; c++; }
  const v = m.idx[f.start] * 3;
  return { p: [p[0] / c, p[1] / c, p[2] / c], n: [m.nrm[v], m.nrm[v + 1], m.nrm[v + 2]] };
}

function flatten(m: HeroMesh): HeroInstance[] {
  const out: HeroInstance[] = [];
  const walk = (I: HeroInstance, depth: number) => {
    out.push(I); if (depth > 4) return;
    for (const c of I.mod.mesh.instances) {
      const t: [number, number] = [I.t[0] * c.t[0] + I.n[0] * c.t[1], I.t[1] * c.t[0] + I.n[1] * c.t[1]], a = c.o[0] * I.scale[0], d = c.o[2] * I.scale[2];
      walk({ mod: c.mod, o: [I.o[0] + I.t[0] * a + I.n[0] * d, I.o[1] + c.o[1] * I.scale[1], I.o[2] + I.t[1] * a + I.n[1] * d], t, n: [-t[1], t[0]], scale: [c.scale[0] * I.scale[0], c.scale[1] * I.scale[1], c.scale[2] * I.scale[2]], opts: { win: c.opts.win ?? I.opts.win, surf: c.opts.surf ?? I.opts.surf } }, depth + 1);
    }
  };
  for (const I of m.instances) walk(I, 0);
  return out;
}

/** Applies a calibration to one built LOD in place. */
function calibrateMesh(m: HeroMesh, C: Calibration, ground: number, graded: boolean, finished: boolean) {
  const K = C.facades.map(correction), art = new Set(C.art ?? []);
  const pick = (p: Vec3, n: Vec3, s?: HeroSurface) => { const i = C.facades.findIndex((f) => (!f.of || (!!s && f.of(s, tileOf(s)))) && (!f.when || f.when(p[1] - ground, n, p))); return i < 0 ? C.facades.length - 1 : i; };
  const memo = C.facades.map(() => new Map<string, HeroSurface>());
  const surf = (s: HeroSurface, z: number) => {
    if (C.keep?.(s)) return s;
    const t = tileOf(s); if (t && C.tiles?.[t]) return s;
    const key = JSON.stringify(s); let o = memo[z].get(key);
    if (!o) memo[z].set(key, (o = remapSurf(s, C.facades[z], K[z], art)));
    return o;
  };
  const win = (w: HeroWindow, z: number) => remapWin(w, C.facades[z], K[z], graded, finished);

  const S = m.surfs, out: HeroSurface[] = [S[0]], index = new Map<HeroSurface, number>();
  const held = new Map<HeroSurface, HeroSurface>();
  for (const f of m.faces) {
    let o: HeroSurface;
    if (spared.has(f)) {
      if (f.win >= 0) { sparedWin.add(m.wins[f.win]); continue; }
      o = held.get(S[f.surf]) ?? { ...S[f.surf] }; held.set(S[f.surf], o); sparedSurf.add(o);
    } else {
      const { p, n } = centre(m, f);
      if (f.win >= 0) { m.wins[f.win] = win(m.wins[f.win], pick(p, n)); continue; }
      o = surf(S[f.surf], pick(p, n, S[f.surf]));
    }
    let i = index.get(o);
    if (i === undefined) { i = out.push(o) - 1; index.set(o, i); }
    f.surf = i;
  }
  m.surfs = out;

  // each placement resolves its own overrides first, so recoloured parts are corrected from their real colour
  const inst = flatten(m), mods = new Set<HeroModule>();
  const flat = inst.map((I) => {
    const src = I.mod.mesh, at: Vec3 = [I.o[0], I.o[1] + 0.8, I.o[2]], nn: Vec3 = [I.n[0], 0, I.n[1]], z = pick(at, nn);
    mods.add(I.mod);
    const so = I.opts.surf, wo = I.opts.win;
    const slot = new Map<HeroSurface, HeroSurface>();
    for (const s of src.surfs) { const a = so ? { ...s, ...((typeof so === 'function' ? so(s) : so) ?? {}) } : s; slot.set(s, surf(a, pick(at, nn, a))); }
    const W = src.wins.map((w, i) => win(wo ? { ...w, ...((typeof wo === 'function' ? wo(w, i) : wo) ?? {}) } : w, z));
    return { ...I, opts: { ...I.opts, surf: (s: HeroSurface) => slot.get(s), win: (_w: HeroWindow, i: number) => W[i] } };
  });
  for (const mod of mods) mod.mesh.instances.length = 0;
  m.instances.splice(0, m.instances.length, ...flat);
}

/** Traced sky light: lower storeys and recesses sit in the soft shade of the street. */
const STREET: RelightDay = { contrast: 0.7, form: 0.4, range: [0.72, 1.12], reach: 6, inter: 0.35, side: [0.85, 0.52], sideK: 0.12, tint: 0.6, bounce: 1, vertex: 0.5, rise: [0.82, 16], glass: 0.35 };

/** Wraps a hero so its built mesh, glazing and light pass through the calibration. */
export function calibrate(h: HeroBuilding, C: Calibration): HeroBuilding {
  let finish = h.finish;
  if (C.finish) {
    const f: HeroFinish = resolveFinish(h.finish ?? { preset: 'kept', probes: [] })!;
    finish = { ...f, glass: { ...f.glass, ...C.finish.glass }, weather: C.finish.weather ?? f.weather, clear: C.finish.clear ?? f.clear };
    if (C.finish.mullions && f.mullions) finish.mullions = { ...(f.mullions === true ? {} : f.mullions), color: C.finish.mullions };
  }
  const art = new Set(C.art ?? []);
  const R = C.relight ?? {};
  const relight: Relight = {
    lods: 1, ...R, day: { ...STREET, ...R.day },
    // relighting would overwrite the occlusion that carries the correction of colour tiles
    skip: (s) => { const t = tileOf(s); return sparedSurf.has(s) || (!!t && (art.has(t) || !!C.tiles?.[t])) || !!C.keep?.(s) || !!R.skip?.(s); },
    skipWin: (w) => sparedWin.has(w) || !!R.skipWin?.(w),
  };
  return {
    ...h, finish, relight,
    build(c) {
      h.build(c);
      calibrateMesh(c.m, C, c.b[0]?.groundY ?? 4, !!h.sculpt && c.lod < 2, !!finish && c.lod < 2);
    },
  };
}

const list = (s: string) => s.split(' ');
const each = (s: string, g: TileGrade) => Object.fromEntries(list(s).map((t) => [t, g]));
const tints = (s: string) => { const set = new Set(list(s)); return (q: { tint?: string }) => !!q.tint && set.has(q.tint); };

/** `seen` is each facade in the game before correction, `real` the same facade averaged over daylight street photographs. */
export const CAL: Calibration = {
  facades: [
    { of: (s, t) => s.mat === 'foliage' && !t, sat: 0.85, gain: 0.85, bounce: 0.7 },
    { of: (s, t) => t === 'column' || (s.tint === '#94969a'), seen: '#7a8087', real: '#827f7c', hue: 0.8, range: [1, 1.1], bounce: 0.9 },
    { of: tints('#5c6062'), seen: '#3d4651', real: '#34383a', hue: 1, range: [0.6, 1], bounce: 0.8 },
    { of: tints('#eef2f6 #b0b8c0'), seen: '#b2b8be', real: '#a0a5ab', response: 1, range: [0.75, 1], bounce: 0.8 },
    { of: tints('#8c96a0'), gain: 1.25 },
    { of: tints('#d0d6dc'), gain: 0.9 },
    { of: tints('#a8aeb4'), gain: 0.75 },
    { when: (h) => h < 10.6 },
    { glass: 0.92, glassTint: ['#6c747c', 0.5] },
  ],
  tiles: {
    ...each('drumA drumC', { seen: '#447b73', real: '#34504a', hue: 0.8, range: [0.65, 1], sat: 0.9, lamps: 0.6 }),
    lobby: { seen: '#446866', real: '#3a544f', hue: 0.8, range: [0.65, 1], contrast: 0.85, lamps: 0.7 },
    podium: { gain: 0.7, contrast: 1.1, sat: 0.8 },
    canopy: { gain: 0.85, sat: 0.9, contrast: 0.85 },
    hedge: { gain: 0.8, sat: 0.85 },
    bark: { gain: 0.8, sat: 0.6 },
  },
  art: list('spandrel veil far farlit gap signs drumN hall'),
  keep: (s) => s.tint === '#34403f' || s.mat === 'bronze',
  finish: { mullions: '#b4bac0', glass: { contrast: 0.85, sat: 0.55 } },
  relight: { day: { contrast: 0.4, range: [0.85, 1.08], rise: [0.95, 12], reach: 6, vertex: 0.3, glass: 0.2 } },
};
