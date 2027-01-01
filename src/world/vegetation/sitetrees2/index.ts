/** Stands the individually modelled trees of Shenton Way in place of the generated ones. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import { makeFrame, type Frame } from '../../../sim/track/surface';
import { headingAlong, registry, type ResolvedPlant } from '../core/api';
import type { VegDriver } from '../runtime/driver';
import { INFO } from '../runtime/field';
import { FIRST as BASE, HOST } from '../sitetrees/models';
import { isSited } from '../sitetrees/sets';
import { FIRST, FORMS } from './models';
import { PLAN, type Side } from './plan';

export interface SiteTrees { stats: Record<string, unknown>; dispose(): void }
/** Multipliers on height and crown width. */
export interface Sizing { h?: number; w?: number }
interface Roads { surfaceAt?(x: number, z: number, y?: number, out?: { y: number; kind: string }): { y: number; kind: string } | null }

/** Model bounds run this far past the leafy mass. */
const BOUND_H = 1.02, BOUND_W = 1.08;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function startSiteTrees(ctx: WorldContext, race: RaceSession, d: VegDriver, plan: Side[] = PLAN, size: Sizing = {}): SiteTrees | null {
  const t = trackOf(race.track), view = d.view;
  const model = (v: number) => view?.siteModel(FIRST - BASE + v) ?? null;
  if (!t || !view || !plan.length || FORMS.some((_, v) => !model(v))) return null;
  const t0 = performance.now(), f = d.field, undo: (() => void)[] = [];
  f.sync();
  const s0 = Math.min(...plan.map((p) => p.s0)), s1 = Math.max(...plan.map((p) => p.s1)), reach = Math.max(...plan.map((p) => p.reach));

  // Samples of the route, for finding which trees stand beside the stretch.
  const line: Frame[] = [];
  for (let s = s0; s <= s1 + 0.01; s += 4) line.push(t.frameAt(0, s, makeFrame()));
  const pad = reach + 15, box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const q of line) { box[0] = Math.min(box[0], q.x - pad); box[1] = Math.min(box[1], q.z - pad); box[2] = Math.max(box[2], q.x + pad); box[3] = Math.max(box[3], q.z + pad); }
  const beside = (i: number) => {
    const D = f.d, info = INFO[D.sp[i]];
    if (info.kind !== 'tree' || info.family === 'hero' || isSited(D.sp[i], D.variant[i], D.custom[i])) return false;
    const x = D.x[i], z = D.z[i];
    let q = line[0], bd = Infinity;
    for (const c of line) { const e = (c.x - x) ** 2 + (c.z - z) ** 2; if (e < bd) { bd = e; q = c; } }
    // Trees in planters on a building's terrace stay.
    if (bd > pad * pad || Math.abs(D.y[i] - q.y) > 1.4) return false;
    const dx = x - q.x, dz = z - q.z, s = q.s + dx * q.fx + dz * q.fz, off = dx * q.fz - dz * q.fx;
    const side = off > 0 ? 1 : -1, e = Math.abs(off) - (side > 0 ? q.L : q.R);
    return plan.some((p) => p.side === side && s >= p.s0 && s <= p.s1 && e <= p.reach);
  };
  let replaced = 0;
  f.forCells(box[0], box[1], box[2], box[3], (c) => {
    const one = (i: number) => { if (f.d.on[i] && beside(i)) replaced++; };
    for (let i = c.start; i < c.end; i++) one(i);
    c.extra?.forEach(one);
  });

  const roads = ctx.world.services.get('roads') as Roads | undefined, hit = { y: 0, kind: '' };
  const fr = makeFrame(), plants: ResolvedPlant[] = [], missed: number[] = [];
  for (const P of plan) for (const [s, e, v, h0, w0, turn] of P.trees) {
    const m = model(v)!, h = h0 * (size.h ?? 1), w = w0 * (size.w ?? 1);
    t.frameAt(0, s, fr);
    const off = P.side > 0 ? fr.L + e : -(fr.R + e), x = fr.x + fr.fz * off, z = fr.z - fr.fx * off;
    const g = roads?.surfaceAt?.(x, z, fr.y, hit), y = g ? g.y : ctx.world.groundHeight(x, z);
    if (g?.kind === 'water' || !(Math.abs(y - fr.y) < 1.5)) { missed.push(s); continue; }
    const a = (turn * Math.PI) / 180, rx = -P.side * fr.fz, rz = P.side * fr.fx;
    const dx = rx * Math.cos(a) + fr.fx * Math.sin(a), dz = rz * Math.cos(a) + fr.fz * Math.sin(a);
    const scale = clamp((h * BOUND_H) / m.height, 0.6, 1.6);
    plants.push({ species: HOST, x, y: y - 0.05, z, heading: headingAlong(dx, dz), scale, spread: clamp((w * BOUND_W) / (m.crown * scale), 0.7, 1.4), variant: FIRST + v });
  }
  if (!plants.length) return null;
  // By place, so trees another system adds here later give way too.
  undo.push(f.hide({ bounds: box, plant: beside }));
  registry.plants.add(plants); registry.version++;
  f.sync();
  const ids = f.idsOf(plants);
  if (ids) f.unhide(ids);
  undo.push(() => { if (registry.plants.delete(plants)) { registry.version++; f.sync(); } });
  view.snap();
  return {
    stats: { trees: plants.length, replaced, missed, ms: Math.round(performance.now() - t0) },
    dispose() { for (const u of undo.splice(0).reverse()) u(); view.snap(); },
  };
}
