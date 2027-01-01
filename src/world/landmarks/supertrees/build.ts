import { defineBuild, MeshBuilder, type QualityTier } from '../_kit/kit';
import { cellMesh, detailMesh } from './cells';
import { Emit } from './mesh';
import { SITES, type TreeSite } from './sites';
import { buildSkyway, skywayExtras } from './skyway';
import { loadFit } from './supertrees-fit';
import { buildRebuilt, rebuiltExtras } from './supertrees-rebuild';
import { loadRebuild } from './supertrees-rebuild-tex';
import { buildBeds, makeMats, roadSide } from './tree';

/** Culling cells of the near LOD. */
const cellOf = (t: TreeSite) => (t.cluster !== 'grove' ? t.cluster : t.z < -20 ? 'grove-north' : t.x > 15 ? 'grove-east' : 'grove-south');
/** Metres from the nearest trunk within which a cell draws its full build. */
const REACH: Record<QualityTier, number> = { low: 90, medium: 140, high: 220, ultra: 320 };
/** Trees this close to the road or the skyway get the full build. */
const full = (t: TreeSite) => roadSide(t).gap < 30;

function emit(b: MeshBuilder, fn: (e: Emit) => void) {
  const e = new Emit(b);
  e.run(() => fn(e));
}

export default defineBuild({
  async build(b, lod, ctx) {
    await Promise.all([loadRebuild(), loadFit()]);
    const M = makeMats();
    if (lod > 0) {
      emit(b, (e) => {
        SITES.forEach((t, i) => buildRebuilt(e, M, t, i, lod + 2));
        if (lod === 1) buildBeds(e, M, SITES.map((_, i) => i), 2);
        buildSkyway(e, M, lod);
      });
      return;
    }
    const reach = REACH[ctx.tier ?? 'medium'];
    const cells = new Map<string, number[]>();
    SITES.forEach((t, i) => cells.set(cellOf(t), [...(cells.get(cellOf(t)) ?? []), i]));
    for (const [name, list] of cells) {
      const o = { trees: list.map((i) => [SITES[i].x, SITES[i].z] as const), reach };
      b.add(cellMesh(name, o,
        (e) => { for (const i of list) buildRebuilt(e, M, SITES[i], i, 2); buildBeds(e, M, list, 2); },
        (e) => { for (const i of list) buildRebuilt(e, M, SITES[i], i, full(SITES[i]) ? 0 : 1); buildBeds(e, M, list, 0); }));
      b.detail('high', (d) => {
        const ultra = d.atLeast('ultra');
        d.add(detailMesh(name, { ...o, reach: ultra ? 160 : 110 }, (e) => {
          for (const i of list) {
            rebuiltExtras(e, SITES[i], i, false);
            if (ultra) rebuiltExtras(e, SITES[i], i, true);
          }
        }));
      }, { light: 'none' });
    }
    const c = new MeshBuilder(0, 'skyway');
    emit(c, (e) => buildSkyway(e, M, 0));
    for (const m of [...c.finish().children]) { m.name = 'lm-supertrees-skyway'; b.add(m); }
    b.detail('high', (d) => emit(d, (e) => skywayExtras(e, M, false)), { light: 'none' });
    b.detail('ultra', (d) => emit(d, (e) => skywayExtras(e, M, true)), { light: 'none' });
  },
});
