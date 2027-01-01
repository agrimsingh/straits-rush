/** Restores tree-lined avenues that race clearance and landmark masks emptied, following the corridor survey. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { trackOf, type Track } from '../../../sim/track';
import type { CrowdsService } from '../../crowds/api';
import type { Trackside } from '../../trackside/types';
import { registry } from '../core/api';
import { beatKey, heldBeats } from '../nightbough/gate';
import type { VegDriver } from '../runtime/driver';
import type { VegField } from '../runtime/field';
import { plantStretch, standing } from './plant';
import { Site } from './site';
import type { Stretch } from './types';

export interface Avenue { stats: Record<string, unknown>; dispose(): void }

function build(ctx: WorldContext, race: RaceSession, t: Track, ts: Trackside | undefined, f: VegField, st: Stretch, undo: (() => void)[]) {
  const all = [...st.rows, ...(st.beds ?? [])];
  const s0 = Math.min(...all.map((r) => r.s0)), s1 = Math.max(...all.map((r) => r.s1));
  const reach = Math.max(20, ...all.map((r) => r.e[1] + 8));
  const site = new Site(ctx, t, ts, s0, s1, reach + 20, race.root);
  const got = plantStretch(site, st, standing(site, f, s0, s1, reach));
  // Onlookers derived before the beds were laid would stand inside them or out of sight behind them.
  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds) got.ground.forEach((g, i) => undo.push(crowds.suppress(`vegetation:avenue:${st.id}:${i}`, { ring: g.ring, minY: g.y - 2, maxY: g.y + 3 })));
  if (got.gone.size) undo.push(f.hide({ bounds: site.box, plant: (i) => got.gone.has(i) }));
  for (const k of got.trees) if (k.beat !== undefined) { const key = beatKey(k.p.x, k.p.z); heldBeats.set(key, k.beat); undo.push(() => { heldBeats.delete(key); }); }
  if (got.plants.length) {
    registry.plants.add(got.plants); registry.version++;
    f.sync();
    const ids = f.idsOf(got.plants);
    if (ids) f.unhide(ids);
    undo.push(() => { if (registry.plants.delete(got.plants)) { registry.version++; f.sync(); } });
  }
  return { trees: got.trees.length, low: got.plants.length - got.trees.length, replaced: got.gone.size };
}

export function startAvenue(ctx: WorldContext, race: RaceSession, d: VegDriver, plan: Stretch[]): Avenue | null {
  const t = trackOf(race.track);
  if (!t) return null;
  const ts = ctx.services.get('trackside') as Trackside | undefined, f = d.field, undo: (() => void)[] = [], stats: Record<string, unknown> = {};
  const t0 = performance.now();
  f.sync();
  for (const st of plan) {
    try { stats[st.id] = build(ctx, race, t, ts, f, st, undo); } catch (err) { console.warn('[avenue]', st.id, err); }
  }
  stats.ms = Math.round(performance.now() - t0);
  d.view?.snap();
  return { stats, dispose() { for (const u of undo.splice(0).reverse()) u(); d.view?.snap(); } };
}
