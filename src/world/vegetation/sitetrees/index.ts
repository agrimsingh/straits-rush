/** Stands the individually modelled trees of one stretch in place of the generated ones. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import type { Trackside } from '../../trackside/types';
import { standing } from '../avenue/plant';
import { Site } from '../avenue/site';
import type { Band } from '../avenue/types';
import { headingAlong, registry, type ResolvedPlant } from '../core/api';
import type { VegDriver } from '../runtime/driver';
import { INFO } from '../runtime/field';
import { FIRST, FORMS, HOST } from './models';
import { PLAN, type Side } from './plan';

export interface SiteTrees { stats: Record<string, unknown>; dispose(): void }
/** Multipliers on height and crown width. */
export interface Sizing { h?: number; w?: number }

/** Model bounds run this far past the leafy mass. */
const BOUND_H = 1.02, BOUND_W = 1.08;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const NUDGE: [number, number][] = [[0, 0], [1.2, 0], [-1.2, 0], [0, 0.8], [2.4, 0], [-2.4, 0], [0, 1.6], [2.4, 1.2], [-2.4, 1.2], [3.6, 0], [-3.6, 0]];

export function startSiteTrees(ctx: WorldContext, race: RaceSession, d: VegDriver, plan: Side[] = PLAN, size: Sizing = {}): SiteTrees | null {
  const t = trackOf(race.track), view = d.view;
  if (!t || !view || FORMS.some((_, v) => !view.siteModel(v))) return null;
  const t0 = performance.now(), f = d.field, undo: (() => void)[] = [];
  f.sync();
  const s0 = Math.min(...plan.map((p) => p.s0)), s1 = Math.max(...plan.map((p) => p.s1)), reach = Math.max(...plan.map((p) => p.reach));
  const site = new Site(ctx, t, ctx.services.get('trackside') as Trackside | undefined, s0, s1, Math.max(50, reach + 15), race.root);
  const near = standing(site, f, s0, s1, reach + 4).filter((k) => k.tall);
  const gone = new Set<number>(), plants: ResolvedPlant[] = [], missed: number[] = [];
  for (const P of plan) {
    for (const k of near) if (k.side === P.side && k.s >= P.s0 && k.s <= P.s1 && k.e <= P.reach && INFO[f.d.sp[k.i]].kind === 'tree') gone.add(k.i);
    const band: Band = { s0: P.s0, s1: P.s1, side: P.side, e: [0, reach], claim: true, tarmac: true };
    for (const [s, e, v, h0, w0, turn] of P.trees) {
      const m = view.siteModel(v)!, h = h0 * (size.h ?? 1), w = w0 * (size.w ?? 1);
      let placed = false;
      for (const [ds, de] of NUDGE) {
        const q = site.ground(band, s + ds, e + de);
        if (!q || !site.fits(band, q, h, Math.max(0.9, w * 0.16), 1.5)) continue;
        if (plants.some((p) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 16)) continue;
        const fr = site.frame(s + ds), a = (turn * Math.PI) / 180;
        // Toward the road, then ahead.
        const rx = -P.side * fr.fz, rz = P.side * fr.fx;
        const dx = rx * Math.cos(a) + fr.fx * Math.sin(a), dz = rz * Math.cos(a) + fr.fz * Math.sin(a);
        const scale = clamp((h * BOUND_H) / m.height, 0.6, 1.6);
        plants.push({ species: HOST, x: q.x, y: q.y - 0.05, z: q.z, heading: headingAlong(dx, dz), scale, spread: clamp((w * BOUND_W) / (m.crown * scale), 0.7, 1.4), variant: FIRST + v });
        placed = true; break;
      }
      if (!placed) missed.push(s);
    }
  }
  if (!plants.length) return null;
  if (gone.size) undo.push(f.hide({ bounds: site.box, plant: (i) => gone.has(i) }));
  registry.plants.add(plants); registry.version++;
  f.sync();
  const ids = f.idsOf(plants);
  if (ids) f.unhide(ids);
  undo.push(() => { if (registry.plants.delete(plants)) { registry.version++; f.sync(); } });
  view.snap();
  return {
    stats: { trees: plants.length, replaced: gone.size, missed, ms: Math.round(performance.now() - t0) },
    dispose() { for (const u of undo.splice(0).reverse()) u(); view.snap(); },
  };
}
