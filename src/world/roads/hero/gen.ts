import { fixture, litFixtures } from '../kit/fixture';
import { rectsOverlap } from '../kit/geom';
import type { LayerDef, Planting } from '../kit/layer';
import { heroTarget, placedFor, SHAPES, toWorld, type Placed } from './layout';
import { HERO } from './region';

const layer: LayerDef = {
  id: 'hero',
  maxLod: 1,
  build(ctx) {
    if (!HERO.enabled || !rectsOverlap(ctx.rect, HERO.rect)) return;
    const all = placedFor(ctx.city, ctx.clear), mine: Placed[] = [];
    const clearances: NonNullable<Planting['clearances']> = [];
    let own = false, g = -1;
    for (const p of all) {
      if (p.g !== g) { g = p.g; own = ctx.owns(p.x, p.z); }
      if (!own) continue;
      mine.push(p);
      if (p.k === 'globe') ctx.light({ x: p.x, y: p.y + 3.6, z: p.z, color: 0xffc484, intensity: 1, radius: 13, kind: 'arcade', lamp: { gain: 1, trim: 1 } });
      if (p.k === 'shelter' && litFixtures(ctx)) for (const u of [-2.5, 2.5]) {
        const [x, z] = toWorld(p.x, p.z, p.h, u, -0.8);
        fixture(ctx, x, p.y + 2.6, z, 0xfff0dc, 10);
      }
      if (ctx.lod > 0) continue;
      if (p.k === 'shelter' && !litFixtures(ctx)) for (const u of [-2.5, 2.5]) {
        const [x, z] = toWorld(p.x, p.z, p.h, u, -0.8);
        ctx.light({ x, y: p.y + 2.6, z, color: 0xfff0dc, intensity: 1, radius: 10, kind: 'arcade' });
      }
      if (p.part && p.k !== 'trough') continue;
      ctx.note?.({ target: heroTarget(p.k), kind: p.k, x: p.x, y: p.y, z: p.z, heading: p.h, height: SHAPES[p.k][2] });
      const [hx, hz] = SHAPES[p.k];
      if (p.k === 'cushion') clearances.push({ corridor: [toWorld(p.x, p.z, p.h, 0, -4), toWorld(p.x, p.z, p.h, 0, 1)], halfWidth: 1.8, affects: 'understory' });
      else if (p.k === 'chain') clearances.push({ corridor: [[p.x, p.z], toWorld(p.x, p.z, p.h, 19.2, 0)], halfWidth: 1.5, affects: 'all' });
      else {
        const along = Math.max(hx, hz), r = Math.min(hx, hz), a = Math.max(0.3, along - r);
        const ends: [number, number][] = hx >= hz ? [toWorld(p.x, p.z, p.h, -a, 0), toWorld(p.x, p.z, p.h, a, 0)] : [toWorld(p.x, p.z, p.h, 0, -a), toWorld(p.x, p.z, p.h, 0, a)];
        clearances.push({ corridor: ends, halfWidth: r + (p.k === 'shelter' ? 2 : p.k === 'globe' ? 1.6 : 1.0), affects: p.k.startsWith('barrier') ? 'understory' : 'all' });
      }
    }
    // The real forecourt is open paving with trees in pits.
    if (ctx.lod === 0 && ctx.owns(30, -270) && mine.some((p) => p.k === 'globe')) clearances.push({ corridor: [[19, -252], [32, -282]], halfWidth: 4.5, affects: 'understory' });
    if (clearances.length) ctx.plant({ clearances });
    if (mine.length) ctx.emit(mine);
  },
};
export default layer;
