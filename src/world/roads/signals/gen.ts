import type { LayerDef, Planting } from '../kit/layer';
import { drawPole } from './draw';
import { drawGantry, drawSign, type Clearing } from './draw-signs';
import { Assembly } from './hero/assemble';
import { packKit } from './hero/kit';
import { packLamps, type FaceOut, type Lamp, type TileFaces } from './lamps';
import { lampLight } from './obstacles';
import { contentIn } from './race-dress';
import { warm } from './signs';

const layer: LayerDef = {
  // Planning the city-wide gantry set once keeps tile builds short.
  init(city) { warm(city); },
  id: 'signals',
  maxLod: 2,
  build(ctx) {
    const m = ctx.mesh('solid');
    const faces: FaceOut[] = [], clearing: Clearing[] = [], lamps: Lamp[] = [];
    const kit = new Assembly(ctx, lamps, faces, clearing), detailed = ctx.lod === 0 && ctx.quality !== 'low';
    const { poles, signs, gantries } = contentIn(ctx);
    for (const g of gantries) if (ctx.lod < 2 || g.kind !== 'height') drawGantry(ctx, g, faces, m, clearing, detailed ? kit : undefined);
    if (ctx.lod < 2) {
      const near = ctx.lod ? m : ctx.mesh('solid:near');
      if (detailed) {
        for (const p of poles) kit.pole(p);
        for (const s of signs) if (s.fit) kit.sign(s); else drawSign(ctx, s, faces, m, near, clearing);
      } else {
        for (const p of poles) drawPole(ctx, p, lamps, near, m);
        for (const s of signs) if ((s.plates.length || s.kind === 'camera') && (ctx.quality !== 'low' || s.kind === 'twin' || s.geo || (s.fit && !s.fit.city))) drawSign(ctx, s, faces, m, near, clearing);
      }
      near.reset();
    }
    m.reset();
    if (clearing.length) ctx.plant({ clearances: clearing as Planting['clearances'] });
    if (ctx.lod === 0) for (const f of faces) if (f.g < 1.5) f.lit = lampLight(ctx.city, f.x, f.y, f.z, f.h);
    if (lamps.length || faces.length || kit.parts.length) ctx.emit({ lamps: packLamps(lamps), faces, ...(kit.parts.length ? { kit: packKit(kit.parts) } : {}) } satisfies TileFaces);
  },
};
export default layer;
