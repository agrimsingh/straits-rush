import type { LayerDef } from '../kit/layer';
import { FAR_PX, nearPx, rasterCover, type Splat } from './cover';
import { buildCityShore } from './city-shore';
import { buildHero, type HeroChunk, type HeroTile } from './hero';
import { chunkMesh, Chunks } from './hero-kit';
import { heroOn } from './hero-plan';
import { STRETCH_RING } from './hero-surf';
import { buildLandscape } from './landscape';
import { layoutOf } from './layout';
import { buildAreas, buildPaths } from './paths';
import { pitGround } from './pits';
import { buildPiers, buildShore } from './shore';
import { CHANNEL } from './surf';
import { TileGround } from './terrain';

/** Terrain, ground cover and waterfront. */
const layer: LayerDef = {
  id: 'ground',
  init(city) { layoutOf(city); },
  build(ctx) {
    const L = layoutOf(ctx.city);
    const G = new TileGround(L.model, ctx.rect, ctx.lod, ctx.clear);
    const m = ctx.mesh(CHANNEL);
    G.build(m, ctx.lod < 2 && heroOn(ctx.city) ? STRETCH_RING : null);
    const C = ctx.lod === 0 && ctx.quality !== 'low' && heroOn(ctx.city) ? new Chunks(true, 32) : null;
    let hard: Uint8Array | undefined;
    if (m.triCount) {
      const paint = L.paintIn(ctx.rect);
      const nearN = ctx.lod === 0 ? nearPx(ctx.quality) : 0;
      const splat: Splat = {
        far: rasterCover(ctx.city, ctx.rect, FAR_PX, paint, true),
        near: nearN ? rasterCover(ctx.city, ctx.rect, nearN, paint, false) : null,
        nearN,
      };
      ctx.emit(splat);
      if (C && splat.near) {
        // coarse mask of hard ground, for fitting tree pits
        const N = 64, k = nearN / N; hard = new Uint8Array(N * N);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = ((Math.floor((j + 0.5) * k)) * nearN + Math.floor((i + 0.5) * k)) * 4; hard[j * N + i] = splat.near[o] < 60 && splat.near[o + 1] < 60 ? 1 : 0; }
      }
    }
    buildAreas(ctx, L, G);
    buildPaths(ctx, L, G);
    buildShore(ctx, L, G, C);
    buildPiers(ctx, L, C);
    buildLandscape(ctx, L, G, C);
    // One set of ground data for tree pits per near tile, on whichever hero payload the tile has.
    const pits = ctx.lod === 0 && heroOn(ctx.city) ? pitGround(ctx.city, ctx.rect, hard) : undefined;
    const sent = buildHero(ctx, L, G, pits);
    if (C) {
      buildCityShore(ctx, L, C);
      const chunks: HeroChunk[] = [...C.map.values()].filter((c) => c.near.triCount || c.far.triCount).map((c) => ({ x: c.x, z: c.z, half: c.half, city: true, far: chunkMesh(c, false), near: chunkMesh(c, true) }));
      if (chunks.length || hard) ctx.emit({ hero: true, site: null, paved: new Float32Array(0), chunks, hard, pits: sent ? undefined : pits } satisfies HeroTile);
    }
  },
};
export default layer;
