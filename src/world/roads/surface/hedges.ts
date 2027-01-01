// Low clipped hedges in the kerbside beds of arterial roads. The vegetation renderer draws them.
import { isFitted } from '../kit/fullerton';
import { hash, hashStr } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import { occupied } from '../kit/occupied';
import type { RoadEdge } from '../kit/types';
import { raceArea } from '../kit/race';
import { model } from './footway';
import { newAt, rankOf, stripAt } from './net';
import { nearRace } from './race-side';
import { F_ISLAND, F_MEDIAN, F_SOFT } from './pieces';
import { hasNarrowMedian, medianTrim, WALK_SITES } from './sites';
import { MEDIAN, sideAt, WALK } from './verge';

/** Arterials photographed with a hedge directly behind the kerb. */
const HEDGED = /^(Shenton Way|Raffles Quay|Robinson Road|Cecil Street|Anson Road|Bras Basah Road|Nicoll Highway|Temasek Avenue|Temasek Boulevard|Raffles Boulevard|Bayfront Avenue|Central Boulevard|Orchard Road|Penang Road|Victoria Street|Rochor Road|Havelock Road)$/;
const BUSINESS = new Set(['cbd', 'marina-bay', 'civic-district', 'orchard', 'tanjong-pagar']);

export function hedged(e: RoadEdge): boolean {
  if (WALK_SITES[e.geo[0]]) return true;
  if (!e.name || e.grade !== 'ground' || e.link || e.slip || isFitted(e) || /^(Fullerton Road|Esplanade Drive|Collyer Quay)$/.test(e.name)) return false;
  const r = rankOf(e);
  if (r < 3 || r > 5) return false;
  return HEDGED.test(e.name) || (r >= 4 && BUSINESS.has(e.district) && hash(hashStr(e.name), 29) < 0.5);
}

/** Distance from the kerb to the middle of the hedge. */
const OUT = 1.15;

export function kerbHedges(ctx: TileCtx) {
  if (ctx.quality === 'low') return;
  // ground dresses the verges beside race routes
  const race = raceArea(ctx.clear), rich = ctx.quality !== 'medium';
  const mod = model(ctx.city), a = newAt(), lines: NonNullable<Planting['lines']> = [];
  const blocked = (x: number, y: number, z: number) => !ctx.clear.empty && (['props', 'edges', 'cut', 'walks'] as const).some((k) => ctx.clear.blocked(k, x, z, 1.2, y, y + 1));
  for (const e of ctx.city.edgesIn(ctx.rect, 16)) {
    if (!hedged(e) || ctx.city.innerEdges.has(e.id) || (!rich && !HEDGED.test(e.name!))) continue;
    const v = mod.verges.get(e.id), L = v.st.s[v.st.n - 1], n = Math.max(1, Math.round(L / 3));
    for (const sd of v.sides) {
      // the kerbside of a one-way arterial; its far side is usually lawn
      if ((e.oneway && sd.sg < 0) || (WALK_SITES[e.geo[0]] && WALK_SITES[e.geo[0]] !== sd.sg)) continue;
      let run: [number, number, number][] = [];
      const flush = () => {
        if (run.length >= 3) lines.push({ species: 'hedge-low', points: run, opts: { seed: Math.floor(hash(run[0][0] | 0, run[0][2] | 0) * 1e6) } });
        run = [];
      };
      for (let i = 0; i <= n; i++) {
        const s = (L * i) / n, c = sideAt(sd, s);
        let ok = c.kind === WALK && c.g >= 1.7 && !mod.nearPad(e.id, s, sd.sg);
        if (ok) {
          stripAt(v.st, s, a);
          const l = sd.sg * (a.h + OUT), x = a.x + a.lx * l, z = a.z + a.lz * l;
          const p = ctx.owns(x, z) ? mod.at(x, z) : null;
          ok = !!p && p.edge === e.id && !!(p.f & F_SOFT) && !(p.f & (F_MEDIAN | F_ISLAND));
          if (ok) {
            const y = mod.pieceY(p!, x, z);
            ok = mod.lift(x, z, y) === 1 && !occupied(ctx.city, x, z, 0.7) && !blocked(x, y, z) && !ctx.city.buildingAt(x, z) && !(race && nearRace(race, x, z, y, 16));
            if (ok) run.push([x, y, z]);
          }
        }
        if (!ok) flush();
      }
      flush();
    }
  }
  if (lines.length) ctx.plant({ lines });
}

/** The calm burgundy mass of the layered bed model. */
const BURGUNDY = 5;

/** Low burgundy shrubs down the narrowed medians, in place of the generated planting. */
export function redMedians(ctx: TileCtx) {
  const mod = model(ctx.city), a = newAt(), plants: NonNullable<Planting['plants']> = [], clearances: NonNullable<Planting['clearances']> = [];
  const blocked = (x: number, y: number, z: number) => !ctx.clear.empty && (['props', 'edges', 'cut'] as const).some((k) => ctx.clear.blocked(k, x, z, 1, y, y + 1));
  for (const e of ctx.city.edgesIn(ctx.rect, 16)) {
    // the northbound carriageway owns the planting
    if (!hasNarrowMedian(e) || e.pts[e.pts.length - 1] > e.pts[2]) continue;
    const v = mod.verges.get(e.id), sd = v.sides[1], L = v.st.s[v.st.n - 1], n = Math.max(1, Math.round(L / 2.1)), step = L / n;
    let run: [number, number][] = [];
    const flush = () => { if (run.length > 1) clearances.push({ corridor: run, halfWidth: 1.4, affects: 'understory' }); run = []; };
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * step, c = sideAt(sd, s);
      stripAt(v.st, s, a);
      const l = -(a.h + c.gap / 2), x = a.x + a.lx * l, z = a.z + a.lz * l;
      const p = c.kind === MEDIAN && ctx.owns(x, z) ? mod.at(x, z) : null;
      if (!p || p.road || !(p.f & F_SOFT)) { flush(); continue; }
      const y = mod.pieceY(p, x, z);
      if (blocked(x, y, z)) { flush(); continue; }
      run.push([x, z]);
      // at this scale one segment is about 2.2 m long, 0.9 m deep and 0.4 m high
      const k = Math.min(0.62, Math.max(0.42, (c.gap - 2 * medianTrim(c.gap) - 0.35) / 1.7));
      plants.push({ species: 'bed-layered', variant: BURGUNDY, position: [x, y - 0.03, z], heading: Math.atan2(-a.dz, a.dx) + (i & 1 ? Math.PI : 0), height: 1.3 * k * (0.95 + 0.12 * hash(i, e.id)) });
    }
    flush();
  }
  if (plants.length) ctx.plant({ plants, clearances });
}
