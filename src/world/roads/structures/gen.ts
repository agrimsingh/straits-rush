import type { LayerDef } from '../kit/layer';
import { NAMED } from './bridges';
import { drawCutting, drawTrench, lining } from './cuttings';
import { drawDeck, drawJunction, touches, type Build } from './decks';
import { cutRanges, isBelow, modelOf } from './model';
import { spansOf } from './spans';
import { drawCrossing, drawLinkway } from './walks';

/** Bridges, flyovers, cuttings, tunnels, overhead bridges and covered linkways. */
const layer: LayerDef = {
  id: 'structures',
  init(city) { modelOf(city); spansOf(city); },
  build(ctx) {
    const { city, clear, lod } = ctx;
    const m = ctx.mesh('solid');
    const b: Build = { ctx, M: modelOf(city), m, near: lod === 0 ? ctx.mesh('solid:near') : m, lod, fine: ctx.quality !== 'low', drapes: [], plants: [], custom: NAMED };
    for (const e of city.edgesIn(ctx.rect, 20)) {
      if (e.grade === 'ground' || isBelow(e)) continue;
      const st = b.M.structure(e);
      if ((st && clear.skipped(st)) || (!clear.empty && e.geo.some((g) => clear.isReplaced(g)))) continue;
      drawDeck(b, e);
    }
    for (const e of city.edgesIn(ctx.rect, 20)) {
      if (!isBelow(e)) continue;
      const st = b.M.structure(e);
      if (st && clear.skipped(st)) continue;
      drawCutting(b, e);
    }
    for (const j of city.junctionsIn(ctx.rect)) drawJunction(b, j);
    for (const c of spansOf(city).in(ctx.rect)) drawCrossing(b, c);
    for (const w of city.walksIn(ctx.rect, 10)) {
      if (w.grade === 'trench' && touches(ctx, w.pts, 12)) {
        const cum = city.walkCum[w.id];
        for (const [i, j] of cutRanges(city, w.pts, true, false, false)) drawTrench(b, lining(b, w.pts, cum, w.width / 2 + 0.25, w.width / 2, cum[i], cum[j], null), 0);
      } else drawLinkway(b, w);
    }
    if (b.drapes.length || b.plants.length) ctx.plant({ lines: b.drapes, plants: b.plants });
  },
};
export default layer;
