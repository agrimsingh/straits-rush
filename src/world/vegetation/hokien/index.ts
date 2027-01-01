/** Stands sea gutta trees modelled for Upper Hokien Street on the trunks of the stretch's stand-ins. */
import type { RaceSession } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import { makeFrame } from '../../../sim/track/surface';
import { ownCanopy, TREES, type OwnTone } from '../../lookdev/stretches/hokien/plants';
import { along, AXIS_S, HOKIEN, leftOf } from '../../lookdev/stretches/hokien/plan';
import { headingAlong, registry, type ResolvedPlant } from '../core/api';
import type { VegDriver } from '../runtime/driver';
import { INFO } from '../runtime/field';
import { FIRST as BASE, HOST } from '../sitetrees/models';
import { FIRST, FORMS } from './models';
import { PLAN, TONE, type Fit, type Side } from './plan';

export interface HokienTrees { stats: Record<string, unknown>; dispose(): void }
/** Multipliers on height and crown width, and changes to the tone. */
export interface Tuning { h?: number; w?: number; tone?: Partial<OwnTone> }

/** Model bounds run this far past the leafy mass. */
const BOUND_H = 1.02, BOUND_W = 1.08;
const BOX: [number, number, number, number] = [-880, -350, -680, -210];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The planned tree nearest a trunk at `s`. */
export function fitAt(plan: Side[], side: number, s: number): Fit | null {
  let best: Fit | null = null, bd = 6;
  for (const P of plan) if (P.side === side) for (const f of P.trees) { const d = Math.abs(f[0] - s); if (d < bd) { bd = d; best = f; } }
  return best;
}

export function startHokien(race: RaceSession, d: VegDriver, plan: Side[] = PLAN, tune: Tuning = {}): HokienTrees | null {
  const t = trackOf(race.track), view = d.view;
  const model = (v: number) => view?.siteModel(FIRST - BASE + v) ?? null;
  if (!t || !view || FORMS.some((_, v) => !model(v))) return null;
  const t0 = performance.now(), f = d.field;
  f.sync();
  const standIn = (i: number) => {
    const D = f.d;
    if (!D.custom[i] || D.y[i] > 7 || !TREES.includes(INFO[D.sp[i]].id)) return false;
    const s = along(HOKIEN, D.x[i], D.z[i]) + AXIS_S;
    return s > 298 && s < 486 && Math.abs(leftOf(HOKIEN, D.x[i], D.z[i])) < 20;
  };
  const fr = makeFrame(), plants: ResolvedPlant[] = [], gone = new Set<number>();
  f.forCells(BOX[0], BOX[1], BOX[2], BOX[3], (c) => c.extra?.forEach((i) => {
    const D = f.d;
    if (!D.on[i] || !standIn(i)) return;
    const x = D.x[i], y = D.y[i], z = D.z[i], side = leftOf(HOKIEN, x, z) > 0 ? 1 : -1;
    const fit = fitAt(plan, side, t.locateOn(0, x, y, z, along(HOKIEN, x, z) + AXIS_S).s);
    if (!fit) return;
    const [s, v, h0, w0, turn] = fit, m = model(v)!, h = h0 * (tune.h ?? 1), w = w0 * (tune.w ?? 1);
    t.frameAt(0, s, fr);
    const a = (turn * Math.PI) / 180, rx = -side * fr.fz, rz = side * fr.fx;
    const dx = rx * Math.cos(a) + fr.fx * Math.sin(a), dz = rz * Math.cos(a) + fr.fz * Math.sin(a);
    const scale = clamp((h * BOUND_H) / m.height, 0.7, 1.4);
    gone.add(i);
    // The same root keeps the baked canopy shadow and the room spectators leave around the trunk.
    plants.push({ species: HOST, x, y, z, heading: headingAlong(dx, dz), scale, spread: clamp((w * BOUND_W) / (m.crown * scale), 0.75, 1.35), variant: FIRST + v });
  }));
  if (!plants.length) return null;
  const show = f.hide({ bounds: BOX, plant: (i) => gone.has(i) });
  registry.plants.add(plants); registry.version++;
  f.sync();
  ownCanopy({ ...TONE, ...tune.tone });
  view.snap();
  return {
    stats: { trees: plants.length, ms: Math.round(performance.now() - t0) },
    dispose() {
      ownCanopy(null);
      if (registry.plants.delete(plants)) { registry.version++; f.sync(); }
      show(); view.snap();
    },
  };
}
