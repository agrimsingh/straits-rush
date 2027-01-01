// Frontages beside the race routes, each modelled from its own photos. A site replaces one or more parts of a
// building and leaves the rest to the shared generator.
import type { BuildCtx } from '../../../core/kit';
import type { Building, GroundPlan, Override, Part, SrcBuilding } from '../../../core/types';
import { HALL_TOP, VENT_TOP, buildDowntownExit } from './downtown-exit';
import { buildBayfrontSubstation } from './bayfront-substation';
import { PARK_TOP, buildParkStreet } from './park-street';
import { buildEastAsia } from './east-asia';
import { ROBINSON80_TOP, buildRobinson80 } from './robinson-80';
import { buildRobinsonCentre } from './robinson-centre';
import { buildShentonHouse } from './shenton-house';
import { SIF_TOP, WING_TOP, buildSifBuilding } from './sif-building';
import { buildConferenceHall } from './conference-hall';

interface Site {
  /** parts drawn here, with the height each was fitted to */
  parts: Record<string, number>;
  height: number;
  /** towers mapped down through the modelled podium, and the height they now start from */
  lift?: Record<string, number>;
  /** real height of a building the map records wrongly */
  raise?: number;
  build(ctx: BuildCtx, part: Part): void;
}

const SITES: Record<string, Site> = {
  w172915367: { parts: { w172915367: 91 }, height: 4.2, build: buildEastAsia },
  w47345022: { parts: { w47345022: 18 }, height: 5.2, build: buildConferenceHall },
  w47345026: { parts: { w1567018852: 18 }, height: 4.4, build: buildRobinsonCentre },
  w611285861: { parts: { 'w611285861.base': 15 }, height: 4.6, lift: { w172915359: 12.6 }, build: buildShentonHouse },
  w172024970: { parts: { w172024970: ROBINSON80_TOP }, height: 4, raise: ROBINSON80_TOP, build: buildRobinson80 },
  w172270415: { parts: { w172270415: WING_TOP }, height: 4, raise: WING_TOP, build: buildSifBuilding },
  w172024972: { parts: { w172024972: 47 }, height: 4, build: buildSifBuilding },
  w172024967: { parts: { w172024967: SIF_TOP }, height: 4, raise: SIF_TOP, build: buildSifBuilding },
  w1010902399: { parts: { w1010902399: PARK_TOP }, height: 4.2, raise: PARK_TOP, build: buildParkStreet },
  w995608540: { parts: { w995608540: PARK_TOP }, height: 4.2, raise: PARK_TOP, build: buildParkStreet },
  w1035318645: { parts: { w1035318645: VENT_TOP }, height: 2.8, raise: VENT_TOP, build: buildDowntownExit },
  w660596707: { parts: { w660596707: HALL_TOP }, height: 2.8, raise: HALL_TOP, build: buildDowntownExit },
  w313646449: { parts: { w313646449: 35 }, height: 5, build: buildBayfrontSubstation },
};

function siteOf(b: Building): Site | undefined {
  const s = SITES[b.id];
  if (!s || b.override?.mass) return undefined;
  return Object.entries(s.parts).every(([id, top]) => b.parts.some((q) => q.id === id && q.p.kit === 'concrete' && q.onGround && Math.abs(q.top - top) < 1)) ? s : undefined;
}

export function siteAdjust(part: Part, src: SrcBuilding, o: Override) {
  const site = SITES[src.id];
  if (site?.raise && part.id === src.id && !o.mass && o.h === undefined && o.addH === undefined && o.parts?.[part.id]?.h === undefined) part.top = site.raise;
  const y = site?.lift?.[part.id];
  if (y === undefined || o.mass || o.parts?.[part.id]?.y0 !== undefined || !part.onGround) return;
  part.base = y; part.y0 = src.ground + y; part.onGround = false;
}

export const hasSite = (b: Building) => !!siteOf(b);

export function sitePlan(b: Building, part: Part): GroundPlan | undefined {
  const s = siteOf(b);
  if (!s) return undefined;
  if (s.parts[part.id] === undefined) return undefined;
  return { height: Math.min(s.height, part.top), recess: 0, edges: 'none', walkable: false };
}

/** Draw this context's modelled parts and return the parts left for the generator. */
export function buildSite(ctx: BuildCtx): Part[] {
  const s = siteOf(ctx.b);
  // runtime cuts and hidden ground floors go through the shared generator
  if (!s || ctx.parts.some((q) => q !== ctx.b.parts[q.index])) return ctx.parts;
  const slot = ctx.g.baseSlot;
  for (const q of ctx.parts) if (s.parts[q.id] !== undefined) s.build(ctx, q);
  ctx.g.baseSlot = slot;
  return ctx.parts.filter((q) => s.parts[q.id] === undefined);
}
