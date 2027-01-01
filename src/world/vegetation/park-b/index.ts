/** Stands the individually modelled trees of Straits View in place of the generated ones. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import type { Trackside } from '../../trackside/types';
import { standing } from '../avenue/plant';
import { Site } from '../avenue/site';
import type { Band } from '../avenue/types';
import { headingAlong, registry, type ResolvedPlant } from '../core/api';
import type { VegDriver } from '../runtime/driver';
import { INFO } from '../runtime/field';
import { HOST, HOST_INDEX } from '../sitetrees/models';
import { FIRST, FORMS, LEAVES, SLOT } from './models';
import { PLAN, type Side } from './plan';

export interface ParkTrees { stats: Record<string, unknown>; /** Settles once near leaf clusters have loaded. */ ready?: Promise<void>; follow(dt: number): void; dispose(): void }
/** Multipliers on height and crown width. */
export interface Sizing { h?: number; w?: number }

interface Fans {
  sets?: Map<string, { n: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }>;
  defs?(): Iterable<{ id: string; spots?: { pos: { x: number; y: number; z: number } }[] }>;
}
const crowds = () => (globalThis as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;

/** Model bounds run this far past the leafy mass. */
const BOUND_H = 1.03, BOUND_W = 1.1;
/** Least distance from a trunk to a spectator. */
const ROOM = 1.3;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const NUDGE: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 0.7], [2, 0], [-2, 0], [0, -0.5], [1.5, 0.8], [-1.5, 0.8], [3, 0], [-3, 0], [0, 1.4], [3, 1], [-3, 1], [4, 0], [-4, 0]];

/** Spectators standing in the box, flat [x, y, z, ...]. Authored groups not built yet are read from their spots. */
function spectators(b: readonly number[]): number[] {
  const out: number[] = [];
  const add = (x: number, y: number, z: number) => { if (x > b[0] && z > b[1] && x < b[2] && z < b[3]) out.push(x, y, z); };
  const F = crowds();
  if (!F?.sets) return out;
  for (const S of F.sets.values()) for (let i = 0; i < S.n; i++) add(S.x[i], S.y[i], S.z[i]);
  // Derived onlookers count once built: their first layout is often replaced.
  if (F.defs) for (const d of F.defs()) {
    if (F.sets.has(d.id) || d.id.startsWith('crowds:onlookers:')) continue;
    for (const q of d.spots ?? []) if (q?.pos) add(q.pos.x, q.pos.y, q.pos.z);
  }
  return out;
}

/** Changes whenever a group of spectators is built, rebuilt or dropped. */
function crowdMark() {
  const F = crowds();
  let k = 0;
  if (F?.sets) for (const S of F.sets.values()) k = (k * 31 + S.n + 1 + (S.n ? Math.floor(S.x[0] * 8) : 0)) % 1e9;
  return k;
}
const fansMark = (a: number[]) => { let k = a.length; for (let i = 0; i < a.length; i++) k = (k * 31 + Math.round(a[i] * 4)) % 1e9; return k; };

export function startParkTrees(ctx: WorldContext, race: RaceSession, d: VegDriver, plan: Side[] = PLAN, size: Sizing = {}): ParkTrees | null {
  const t = trackOf(race.track), view = d.view;
  if (!t || !view || !plan.length || FORMS.some((_, v) => !view.siteModel(SLOT + v))) return null;
  const t0 = performance.now(), f = d.field;
  f.sync();
  const s0 = Math.min(...plan.map((p) => p.s0)), s1 = Math.max(...plan.map((p) => p.s1)), reach = Math.max(...plan.map((p) => p.reach));
  const site = new Site(ctx, t, ctx.services.get('trackside') as Trackside | undefined, s0, s1, Math.max(50, reach + 15), race.root);

  const lay = (fans = spectators(site.box)) => {
    const crowded = (x: number, y: number, z: number) => {
      for (let i = 0; i < fans.length; i += 3) if ((fans[i] - x) ** 2 + (fans[i + 2] - z) ** 2 < ROOM * ROOM && Math.abs(fans[i + 1] - y) < 3) return true;
      return false;
    };
    const plants: ResolvedPlant[] = [], missed: number[] = [], at: number[][] = [];
    for (const P of plan) {
      const band: Band = { s0: P.s0, s1: P.s1, side: P.side, e: [0, reach], claim: true, tarmac: true };
      for (const [s, e, v, h0, w0, turn] of P.trees) {
        const m = view.siteModel(SLOT + v), h = h0 * (size.h ?? 1), w = w0 * (size.w ?? 1);
        if (!m) continue;
        let placed = false;
        for (const [ds, de] of NUDGE) {
          const q = site.ground(band, s + ds, e + de);
          if (!q || crowded(q.x, q.y, q.z) || !site.fits(band, q, h, Math.max(0.9, w * 0.15), 1.5)) continue;
          if (plants.some((p) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 25)) continue;
          const fr = site.frame(s + ds), a = (turn * Math.PI) / 180;
          // Toward the road, then ahead.
          const rx = -P.side * fr.fz, rz = P.side * fr.fx;
          const dx = rx * Math.cos(a) + fr.fx * Math.sin(a), dz = rz * Math.cos(a) + fr.fz * Math.sin(a);
          const scale = clamp((h * BOUND_H) / m.height, 0.6, 1.6);
          plants.push({ species: HOST, x: q.x, y: q.y - 0.05, z: q.z, heading: headingAlong(dx, dz), scale, spread: clamp((w * BOUND_W) / (m.crown * scale), 0.7, 1.4), variant: FIRST + v });
          at.push([s + ds, P.side, +(e + de).toFixed(1)]);
          placed = true; break;
        }
        if (!placed) missed.push(s);
      }
    }
    return { plants, missed, at, fans: fans.length / 3, mark: fansMark(fans) };
  };

  let now = lay();
  if (!now.plants.length) return null;
  const inside = (s: number, side: number, e: number) => plan.some((P) => side === P.side && s >= P.s0 && s <= P.s1 && e <= P.reach);
  const replaced = standing(site, f, s0, s1, reach + 2).filter((k) => k.tall && INFO[f.d.sp[k.i]].kind === 'tree' && inside(k.s, k.side, k.e)).length;
  // Judged by place, so trees that other systems plant here later give way too.
  const seen = new Map<string, boolean>(), mid = (s0 + s1) / 2;
  const show = f.hide({ bounds: site.box, plant: (i) => {
    const D = f.d;
    if (INFO[D.sp[i]].kind !== 'tree' || (D.custom[i] && D.sp[i] === HOST_INDEX && D.variant[i] >= FIRST && D.variant[i] < FIRST + FORMS.length)) return false;
    const key = `${D.x[i]},${D.z[i]}`;
    let r = seen.get(key);
    if (r === undefined) {
      const l = t.locateOn(0, D.x[i], D.y[i], D.z[i], mid), fr = site.frame(l.s), side = l.offset > 0 ? 1 : -1;
      seen.set(key, (r = Math.abs(D.y[i] - l.y) < 8 && inside(l.s, side, Math.abs(l.offset) - (side > 0 ? fr.L : fr.R))));
    }
    return r;
  } });
  const stats: Record<string, unknown> = { replaced };
  const plant = () => {
    registry.plants.add(now.plants); registry.version++;
    f.sync();
    const ids = f.idsOf(now.plants);
    if (ids) f.unhide(ids);
    view.snap();
    Object.assign(stats, { trees: now.plants.length, missed: now.missed, fans: now.fans, at: now.at });
  };
  const lift = () => { if (registry.plants.delete(now.plants)) { registry.version++; f.sync(); } };
  plant();
  const ready = d.showNear(true, LEAVES);
  stats.ms = Math.round(performance.now() - t0);
  let mark = crowdMark(), seenFans = now.mark, left = 6, wait = 0;
  return {
    stats, ready,
    // Onlookers are laid out as the kart nears them, and again when other dressing lands.
    follow(dt) {
      if (left <= 0 || ((wait -= dt) > 0 && !ctx.params.manual)) return;
      wait = 0.5;
      const k = crowdMark();
      if (k === mark) return;
      mark = k;
      const fans = spectators(site.box), m = fansMark(fans);
      if (m === seenFans) return;
      seenFans = m;
      const next = lay(fans);
      if (!next.plants.length) return;
      if (JSON.stringify(next.at) === JSON.stringify(now.at)) { stats.fans = next.fans; return; }
      left--; lift(); now = next; plant();
    },
    dispose() { left = 0; void d.showNear(false); lift(); show(); view.snap(); },
  };
}
