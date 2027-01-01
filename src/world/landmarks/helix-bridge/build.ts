import { defineBuild, type MeshBuilder } from '../_kit/kit';
import bake from './bake';
import { highDetail, ultraDetail } from './detail';
import { fittings } from './fittings';
import { Glare } from './glare';
import { loadFit } from './helix-fit';
import { materials } from './look';
import { Mesher } from './mesh';
import type { G } from './parts';
import { bracing, canopies, helices, lamps } from './steelwork';
import { deck, grindRail, landings, piers, pods, ramps } from './works';

export default defineBuild({
  bake,
  async build(b, lod) {
    await loadFit();
    const g: G = { b, m: new Mesher(b), M: materials(lod), lod, glare: new Glare() };
    deck(g); ramps(g); landings(g); pods(g); piers(g);
    helices(g); bracing(g); canopies(g); lamps(g); grindRail(g); fittings(g);
    const on = (fn: (g: G) => void) => (d: MeshBuilder) => fn({ ...g, b: d, m: new Mesher(d) });
    b.detail('high', on(highDetail), { light: 'none' });
    b.detail('ultra', on(ultraDetail), { light: 'none' });
    b.add(g.glare.build(b.pick(1.6, 1.9, 1.9)));
  },
});
