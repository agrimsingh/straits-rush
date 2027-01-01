import { defineBuild } from '../_kit/kit';
import { buildAnnexes } from './annex';
import bake from './bake';
import { buildHighDetail, buildUltraDetail } from './detail';
import { buildFitout } from './fitout';
import { buildFixtures } from './fixtures';
import { Geo } from './geo';
import { buildGrounds } from './grounds';
import { buildIron } from './iron';
import { look } from './look';
import { loadPhotos } from './photos';
import { buildRailing } from './railing';
import { buildRoof } from './roof';
import { RAILING } from './route';
import { buildTower } from './tower';

export default defineBuild({
  bake,
  async build(b) {
    await loadPhotos();
    const g = new Geo(b), L = look();
    g.run(() => {
      for (const part of [buildRoof, buildTower, buildIron, buildFitout, buildAnnexes, buildGrounds, buildFixtures]) { g.set(); g.field = null; part(g, L); }
    });
    if (b.lod < 2) b.group(RAILING, [0, 0, 0], () => { const r = new Geo(b); r.run(() => buildRailing(r, L)); });
    for (const [tier, part] of [['high', buildHighDetail], ['ultra', buildUltraDetail]] as const) b.detail(tier, (d) => { const x = new Geo(d); x.run(() => part(x, L)); });
  },
});
