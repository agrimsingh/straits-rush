// Facade pieces tuned for how towers read from the race camera, 200 m to 1 km away. Baker only.
import { Rng, hashStr } from '../../core/geom';
import type { Hex, Vec3 } from '../../core/types';
import { at } from '../api';
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface, HeroWindow } from '../api';
import { GLYPHS } from './glyphs';

/** Tuning overrides while iterating: SKYFACE='{"key":1}'. */
const TUNE: Record<string, unknown> = typeof process !== 'undefined' && process.env?.SKYFACE ? JSON.parse(process.env.SKYFACE) : {};
export const tune = <T>(k: string, v: T): T => (k in TUNE ? (TUNE[k] as T) : v);

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const rngOf = (...k: (string | number)[]) => new Rng(hashStr(k.join('/')));

/** Flat coated panel without scan noise. */
export const panel = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, rough: 0.45, metal: 0, detail: 0, wear: 0, ...o });

/** One stretch of a storey, in modules [a, b). */
export interface Run { a: number; b: number; lit: number; k: number; blind: number; seed: number }

export interface FloorLight { lit: number; k: number; from: number; to: number }

/**
 * Splits `n` modules of one storey into runs. Lit stretches come from `on`; the rest is cut into
 * runs that share a blind level, as tenants set them.
 */
export function runs(n: number, on: FloorLight[], r: Rng, o: { blind?: number; blindP?: number; min?: number; max?: number; litMax?: number; gap?: number; vary?: number } = {}): Run[] {
  const min = o.min ?? 2, max = o.max ?? 5, out: Run[] = [];
  const state: (FloorLight | null)[] = Array(n).fill(null);
  for (const l of on) for (let i = Math.round(l.from * n); i < Math.min(n, Math.round(l.to * n)); i++) state[i] = l;
  for (let i = 0; i < n;) {
    const s = state[i];
    let e = i + 1; const want = s ? r.int(Math.min(min, o.litMax ?? 4), o.litMax ?? 4) : r.int(min, max);
    while (e < n && state[e] === s && e - i < want) e++;
    if (e < n && state[e] === s && (e + 1 >= n || state[e + 1] !== s)) e++;
    const drawn = r.chance(o.blindP ?? 0.4);
    const blind = drawn ? r2(Math.min(1, (o.blind ?? 0.5) * r.range(0.6, 1.3))) : 0;
    const vary = o.vary ?? 0.35;
    let lit = s ? r2(s.lit * r.range(1 - vary, 1 + vary * 0.5)) : 0;
    if (s && e - i <= 3 && r.chance(o.gap ?? 0.1)) lit = 0;
    out.push({ a: i, b: e, lit, k: s ? s.k : 4000, blind, seed: r.int(1, 99999) });
    i = e;
  }
  return out;
}

export interface Glass {
  tint: Hex; reflect: number; room?: HeroRoom; gain?: number;
  /** Colour of the mullions the stock shader draws between modules. */
  bar?: Hex;
}

/** Glazing of one run of modules. */
export function runPane(m: HeroMesh, f: HeroFrame, s0: number, w: number, y0: number, y1: number, d: number, q: Run, g: Glass) {
  const win: HeroWindow = { room: g.room ?? 'office-open', tint: g.tint, lit: r2(q.lit * (g.gain ?? 1)), kelvin: q.k, blind: q.blind, reflect: g.reflect, seed: q.seed, depth: 6, crop: [0, 0, 1, 1] };
  if (g.bar) { win.bars = [q.b - q.a, 1]; win.frameColor = g.bar; }
  m.pane(f, s0 + q.a * w, y0, s0 + q.b * w, y1, d, win);
}

/**
 * Lights existing runs from `on` and leaves their layout and blinds alone, so the daytime wall is unchanged.
 * A run takes the stretch that covers its middle. `dim` is the chance that a run inside a stretch is half lit.
 */
export function relight(R: Run[], n: number, on: FloorLight[], r: Rng, vary = 0.2, dim = 0): Run[] {
  return R.map((q) => {
    const c = (q.a + q.b) / 2 / n, l = on.find((s) => c >= s.from && c < s.to), v = r.range(1 - vary, 1 + vary * 0.6), u = r.next();
    if (!l) return { ...q, lit: 0 };
    // Blinds hold back most of the room light.
    return { ...q, lit: r2(l.lit * v * (u < dim ? 0.55 : 1) * (1 + q.blind * 2)), k: l.k };
  });
}

/** Opaque coated glass. */
export const coated = (tint: Hex, reflect: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'dark', tint, lit: 0, reflect, seed, depth: 0.6, ...o });

/** Modelled lettering that stays legible where alpha-tested text breaks up. (s, y) is the bottom left. */
export function lettering(m: HeroMesh, f: HeroFrame, key: string, s: number, y: number, w: number, h: number, d: number, front: HeroSurface, side?: HeroSurface, depth = 0.3) {
  const G = GLYPHS[key], gw = Math.round(G.w * G.h), kx = w / gw, ky = h / G.h;
  m.use(front);
  for (let i = 0; i < G.r.length; i += 4) m.rect(f, s + G.r[i] * kx, y + G.r[i + 1] * ky, s + G.r[i + 2] * kx, y + G.r[i + 3] * ky, d);
  if (!side) return;
  m.use(side);
  for (let i = 0; i < G.r.length; i += 4) {
    const a = s + G.r[i] * kx, b = s + G.r[i + 2] * kx, c = y + G.r[i + 1] * ky, e = y + G.r[i + 3] * ky;
    m.box(f, a, c, d - depth, b, e, d, 4 | 8 | 32);
  }
}

/** Many flat quads in one face. */
export class Quads {
  pos: Vec3[] = []; nrm: Vec3[] = []; uv: [number, number][] = []; idx: number[] = [];
  rect(f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d: number) {
    // keep pieces short so the baker leaves them whole
    const nu = Math.ceil((s1 - s0) / 21), nv = Math.ceil((y1 - y0) / 21);
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) this.one(f, s0 + ((s1 - s0) * a) / nu, y0 + ((y1 - y0) * b) / nv, s0 + ((s1 - s0) * (a + 1)) / nu, y0 + ((y1 - y0) * (b + 1)) / nv, d);
  }
  private one(f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d: number) {
    const i = this.pos.length, n: Vec3 = [f.n[0], 0, f.n[1]];
    this.pos.push(at(f, s0, y0, d), at(f, s1, y0, d), at(f, s1, y1, d), at(f, s0, y1, d));
    this.uv.push([s0, y0], [s1, y0], [s1, y1], [s0, y1]);
    for (let k = 0; k < 4; k++) this.nrm.push(n);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  flush(m: HeroMesh, s: HeroSurface) { if (this.idx.length) m.use(s).raw(this.pos, this.nrm, this.uv, this.idx); }
}
