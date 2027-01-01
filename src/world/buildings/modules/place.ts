// Kit-facing side of the shared module library. Runs in workers and holds no three.js.
import { rgbOf } from '../core/facade';
import type { BuildCtx } from '../core/kit';
import type { Frame, PaneOpts, SignOpts, Sink } from '../core/sink';
import type { Hex } from '../core/types';
import catalog from './catalog.json';

export type ModuleId = keyof typeof catalog;
export type ModuleKind = 'ground' | 'upper' | 'column' | 'soffit' | 'floor' | 'canopy';
/** [s0, h0, s1, h1, d] */
export type Rect5 = [number, number, number, number, number];

export interface ModuleInfo {
  kind: ModuleKind;
  /** Nominal size in metres. For `soffit` and `floor`, `h` is the depth back from the outer edge. */
  w: number; h: number;
  /** How far the module reaches behind and in front of the wall plane. */
  back: number; out: number;
  /** Triangles near and far. */
  tris: number[];
  /** Openings left for the kit's glazing, in module coordinates. */
  panes: Rect5[];
  /** Areas meant for lettering. */
  signs: Rect5[];
  about: string;
}
export const MODULES = catalog as unknown as Record<ModuleId, ModuleInfo>;
export const moduleInfo = (id: ModuleId): ModuleInfo => MODULES[id];

/** Floats per placement: module, origin xyz, tangent xz, scale xyz, tint A, tint B, light, warm, shelter, ground, exact. */
export const STRIDE = 16;
export interface PlacementData {
  ids: string[];
  data: Float32Array;
  /** Placements of each building: [first, count, range key]. */
  owners: Record<string, [number, number, string]>;
}

interface Pending { ids: string[]; index: Map<string, number>; data: number[]; owners: PlacementData['owners'] }
const pending = new WeakMap<Sink, Pending>();
let enabled = false;

/** Whether kits may place modules in this thread. The runtime turns it on once the library has loaded. */
export const setModulesEnabled = (on: boolean) => { enabled = on; };

/** True when this build should use modules. Otherwise draw your usual geometry. */
export const modulesOn = (ctx: BuildCtx) => enabled && ctx.lod === 0;

export interface PlaceOpts {
  /** Fitted size in metres; defaults to the nominal size. For `soffit` and `floor`, `h` is the depth. */
  w?: number; h?: number;
  /** Scale of depth for wall modules. */
  depth?: number;
  /** Mirror left to right. */
  flip?: boolean;
  /** Colours of the main and secondary tintable surfaces. */
  tint?: Hex; tint2?: Hex;
  /** Use the tints as given. By default they are graded like the shared building material, so kit colours match. */
  exact?: boolean;
  /** Strength of the module's own night light, 0..2 (default 1), and its warmth 0..1 (default 0.5). */
  light?: number; warm?: number;
  /** 0..1 how sheltered the module is, such as under an arcade. */
  shelter?: number;
}

/** Where a placed module ended up. */
export interface Placed { panes: Rect5[]; signs: Rect5[] }

const pack = (c: Hex) => { const v = rgbOf(c); return v[0] * 65536 + v[1] * 256 + v[2]; };

/**
 * Place a module with its origin at (s, h, d) in frame f. Wall modules start at their bottom-left corner,
 * columns are centred, canopies start at their underside, soffits and floors run back from their outer edge.
 */
export function placeModule(ctx: BuildCtx, id: ModuleId, f: Frame, s: number, h: number, d = 0, o: PlaceOpts = {}): Placed {
  const m = MODULES[id], g = ctx.g;
  let P = pending.get(g);
  if (!P) { P = { ids: [], index: new Map(), data: [], owners: {} }; pending.set(g, P); }
  let i = P.index.get(id);
  if (i === undefined) { i = P.ids.length; P.ids.push(id); P.index.set(id, i); }
  const flat = m.kind === 'soffit' || m.kind === 'floor', w = o.w ?? m.w, sx = w / m.w;
  const sy = flat ? 1 : (o.h ?? m.h) / m.h, sz = flat ? (o.h ?? m.h) / m.h : o.depth ?? 1;
  const s0 = o.flip ? s + (m.kind === 'column' ? 0 : w) : s, kx = o.flip ? -sx : sx;
  const tint = o.tint ?? '#c8c8c4', n = P.data.length / STRIDE;
  const own = (P.owners[ctx.b.id] ??= [n, 0, '']); own[1] = n + 1 - own[0];
  P.data.push(i, f.x + f.tx * s0 + f.nx * d - g.ox, f.y + h, f.z + f.tz * s0 + f.nz * d - g.oz, f.tx, f.tz, kx, sy, sz,
    pack(tint), pack(o.tint2 ?? tint), o.light ?? 1, o.warm ?? 0.5, o.shelter ?? 0, g.groundY, o.exact ? 1 : 0);
  const map = (r: Rect5): Rect5 => {
    const a = s0 + r[0] * kx, b = s0 + r[2] * kx;
    return [Math.min(a, b), h + r[1] * sy, Math.max(a, b), h + r[3] * sy, d + r[4] * sz];
  };
  return { panes: m.panes.map(map), signs: m.signs.map(map) };
}

/** Fill a placed module's openings with the shared glazing. Options go straight to `g.pane`, so room choices such as `pin` pass through. */
export function glaze(g: Sink, f: Frame, p: Placed, slot: number, o: PaneOpts = {}) {
  p.panes.forEach((r, i) => g.pane(f, slot, r[0] - 0.02, r[1] - 0.02, r[2] + 0.02, r[3] + 0.02, r[4], { ...o, seed: o.seed === undefined ? undefined : o.seed + i * 17 }));
}

/** Letter the first sign area of a placed module. */
export function letter(g: Sink, f: Frame, p: Placed, o: SignOpts) {
  const r = p.signs[0]; if (r) g.sign(f, r[0], r[1], r[2], r[3], r[4] + 0.01, { cutout: !o.bg, ...o });
}

/** Number of modules and fitted width that fill `len` metres. */
export function fitRun(id: ModuleId, len: number, w = MODULES[id].w): { n: number; w: number } {
  const n = Math.max(1, Math.round(len / w)); return { n, w: len / n };
}

/** Lay a run of modules between s0 and s1. `pick` chooses each one. */
export function placeRun(ctx: BuildCtx, f: Frame, s0: number, s1: number, h: number, d: number, like: ModuleId, o: PlaceOpts,
  each?: (i: number, n: number) => { id?: ModuleId; o?: PlaceOpts; done?: (p: Placed) => void } | void, w?: number) {
  if (s1 - s0 < 0.5) return 0;
  const r = fitRun(like, s1 - s0, w);
  for (let i = 0; i < r.n; i++) {
    const e = each?.(i, r.n) || {};
    const p = placeModule(ctx, e.id ?? like, f, s0 + i * r.w, h, d, { ...o, ...e.o, w: r.w });
    e.done?.(p);
  }
  return r.n;
}

// ---------- hooks used by core ----------
export const placementCount = (g: Sink) => (pending.get(g)?.data.length ?? 0) / STRIDE;
/** Drop placements made after `n`, when a kit failed. */
export function dropPlacements(g: Sink, n: number) {
  const P = pending.get(g); if (!P) return;
  P.data.length = n * STRIDE;
  for (const id in P.owners) { const o = P.owners[id]; if (o[0] >= n) delete P.owners[id]; else o[1] = Math.min(o[1], n - o[0]); }
}
export function tagPlacements(g: Sink, id: string, key: string) { const o = pending.get(g)?.owners[id]; if (o) o[2] = key; }
export function takePlacements(g: Sink): PlacementData | undefined {
  const P = pending.get(g); if (!P || !P.data.length) return undefined;
  return { ids: P.ids, data: Float32Array.from(P.data), owners: P.owners };
}
